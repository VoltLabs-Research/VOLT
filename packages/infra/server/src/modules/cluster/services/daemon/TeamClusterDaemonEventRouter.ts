import type { RuntimeError } from '@pollium/readable/app/errors';
import analysisExecutionLogService from '@modules/analysis/services/AnalysisExecutionLogService';
import { ProvenanceService } from '@modules/analysis/services/ProvenanceService';
import pluginDebugSessionRegistry from '@modules/plugin/services/PluginDebugSessionRegistryService';
import clusterDaemonLifecycleService from '@modules/cluster/services/daemon/ClusterDaemonLifecycleService';
import daemonSceneArtifactIngestService from '@modules/cluster/services/daemon/DaemonSceneArtifactIngestService';
import teamClusterReverseChannelService from '@modules/cluster/services/reverse-channel/TeamClusterReverseChannelService';
import clusterUpdateService from '@modules/cluster/services/updates/ClusterUpdateService';
import type { DaemonBinding } from '@modules/cluster/services/team-cluster/TeamClusterDaemonConnectionRegistry';
import logger from '@shared/logger';
import type {
    TeamClusterDaemonExposureSnapshotPayload,
    TeamClusterDaemonHeartbeatCommand
} from '@voltstack/daemon-cluster-client';
import type { DaemonJobEvent, DaemonReportEvent } from '@volt/contracts/modules/cluster/daemon-events';

// What a daemon reports in an `event` frame.
export type TeamClusterDaemonEvent =
    | DaemonJobEvent
    | DaemonReportEvent
    | (TeamClusterDaemonHeartbeatCommand & { type: 'runtime-heartbeat' })
    | TeamClusterDaemonExposureSnapshotPayload;

const describe = (error: unknown): string => {
    const appError = error as RuntimeError;
    return `statusCode=${appError.statusCode} message=${appError.message}`;
};

class TeamClusterDaemonEventRouter {
    readonly #provenanceService = new ProvenanceService();

    // An event is about the cluster its connection was signed in as; a failure is logged here, since an
    // event has no answer for the daemon to act on.
    async route(binding: DaemonBinding, event: TeamClusterDaemonEvent): Promise<void> {
        const { teamClusterId } = binding;

        switch (event.type) {
            case 'analysis-job-completion':
            case 'analysis-job-status':
            case 'analysis-stage-status':
            case 'trajectory-raster-job-status':
            case 'trajectory-glb-job-status':
            case 'artifact-upload-job-status':
                await clusterDaemonLifecycleService.processDaemonJobCompletion({
 ...event, teamClusterId 
}).catch((error: unknown) => {
                    logger.warn(`Failed to process daemon job event type=${event.type} ${describe(error)}`);
                });
                return;

            case 'analysis-job-progress':
                clusterDaemonLifecycleService.processDaemonJobProgress({
                    ...event,
                    teamClusterId
                });
                return;

            case 'runtime-heartbeat':
                await clusterDaemonLifecycleService.recordHeartbeat(teamClusterId, event).then(() => {
                    // A daemon on another release than this server is asked to update, once per release.
                    clusterUpdateService.reconcile(teamClusterId).catch((error: unknown) => {
                        logger.warn(`Failed to reconcile the release of teamClusterId=${teamClusterId} ${describe(error)}`);
                    });
                }, (error: unknown) => {
                    logger.warn(`Failed to record daemon heartbeat teamClusterId=${teamClusterId} ${describe(error)}`);
                });
                return;

            case 'analysis-provenance':
                await this.#provenanceService.recordAnalysisExecution({
                    ...event,
                    executedAt: new Date(event.executedAt)
                }).catch((err: unknown) => {
                    logger.warn({ err }, 'Failed to record analysis provenance from daemon event');
                });
                return;

            case 'analysis-log-chunk':
                await analysisExecutionLogService.appendFrameSegments({
                    analysisId: event.analysisId,
                    teamId: event.teamId,
                    trajectoryId: event.trajectoryId,
                    jobId: event.jobId,
                    timestep: event.timestep,
                    segments: event.segments
                }).catch((error: unknown) => {
                    logger.warn(`Failed to append daemon analysis log chunk analysisId=${event.analysisId} timestep=${event.timestep} ${describe(error)}`);
                });
                return;

            case 'debug-log-chunk':
                pluginDebugSessionRegistry.emitLogChunk(event.sessionId, teamClusterId, event.nodeId, event.segments);
                return;

            case 'trajectory-scene-artifact-upsert-batch':
                await daemonSceneArtifactIngestService.processBatch(teamClusterId, event.items).catch((error: unknown) => {
                    logger.warn(`Failed to process daemon scene artifact batch batchSize=${event.items.length} ${describe(error)}`);
                });
                return;

            case 'exposure-snapshot':
                // Exposures are the one report that still names a cluster, each its own: a daemon may
                // only publish its own.
                if (event.exposures.some((exposure) => exposure.teamClusterId !== teamClusterId)) {
                    logger.warn(`Ignoring daemon exposure snapshot that names another cluster teamClusterId=${teamClusterId}`);
                    return;
                }
                teamClusterReverseChannelService.replaceExposures(teamClusterId, event.exposures);
                return;
        }
    }
}

export default new TeamClusterDaemonEventRouter();
