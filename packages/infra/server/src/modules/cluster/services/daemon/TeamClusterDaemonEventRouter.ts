import type { RuntimeError } from '@pollium/readable/app/errors';
import analysisExecutionLogService from '@modules/analysis/services/AnalysisExecutionLogService';
import { ProvenanceService } from '@modules/analysis/services/ProvenanceService';
import pluginDebugSessionRegistry from '@modules/plugin/services/PluginDebugSessionRegistryService';
import clusterDaemonLifecycleService from '@modules/cluster/services/daemon/ClusterDaemonLifecycleService';
import daemonSceneArtifactIngestService from '@modules/cluster/services/daemon/DaemonSceneArtifactIngestService';
import teamClusterReverseChannelService from '@modules/cluster/services/reverse-channel/TeamClusterReverseChannelService';
import type { DaemonBinding } from '@modules/cluster/services/team-cluster/TeamClusterDaemonConnectionRegistry';
import logger from '@shared/logger';
import type {
    TeamClusterDaemonExposureSnapshotPayload,
    TeamClusterDaemonHeartbeatCommand,
    TeamClusterDaemonRuntimeProgressPayload
} from '@voltstack/daemon-cluster-client';
import type { DaemonJobEvent, DaemonStreamEvent } from '@volt/contracts/modules/cluster/daemon-events';

// What a daemon reports in an `event` frame.
export type TeamClusterDaemonEvent =
    | DaemonJobEvent
    | DaemonStreamEvent
    | (TeamClusterDaemonHeartbeatCommand & { type: 'runtime-heartbeat' })
    | TeamClusterDaemonExposureSnapshotPayload
    | TeamClusterDaemonRuntimeProgressPayload;

const describe = (error: unknown): string => {
    const appError = error as RuntimeError;
    return `statusCode=${appError.statusCode} message=${appError.message}`;
};

class TeamClusterDaemonEventRouter {
    readonly #provenanceService = new ProvenanceService();

    // A failure is logged here: an event has no answer for the daemon to act on.
    async route(binding: DaemonBinding, event: TeamClusterDaemonEvent, onHeartbeat: (teamClusterId: string) => void): Promise<void> {
        if ('teamClusterId' in event && event.teamClusterId !== binding.teamClusterId) {
            logger.warn(`Ignoring daemon event with mismatched team cluster id registeredTeamClusterId=${binding.teamClusterId} payloadTeamClusterId=${event.teamClusterId} type=${event.type}`);
            return;
        }

        switch (event.type) {
            case 'analysis-job-completion':
            case 'analysis-job-status':
            case 'analysis-stage-status':
            case 'trajectory-raster-job-status':
            case 'trajectory-glb-job-status':
            case 'artifact-upload-job-status':
                await clusterDaemonLifecycleService.processDaemonJobCompletion(event).catch((error: unknown) => {
                    logger.warn(`Failed to process daemon job event type=${event.type} ${describe(error)}`);
                });
                return;

            case 'runtime-heartbeat':
                onHeartbeat(event.teamClusterId);
                await clusterDaemonLifecycleService.recordHeartbeat(event).catch((error: unknown) => {
                    logger.warn(`Failed to record daemon heartbeat teamClusterId=${event.teamClusterId} ${describe(error)}`);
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
                pluginDebugSessionRegistry.emitLogChunk(event.sessionId, event.teamClusterId, event.nodeId, event.segments);
                return;

            case 'trajectory-scene-artifact-upsert-batch':
                await daemonSceneArtifactIngestService.processBatch(event.items.map((item) => ({
                    ...item,
                    teamClusterId: event.teamClusterId,
                    daemonPassword: event.daemonPassword
                }))).catch((error: unknown) => {
                    logger.warn(`Failed to process daemon scene artifact batch batchSize=${event.items.length} ${describe(error)}`);
                });
                return;

            case 'exposure-snapshot':
                teamClusterReverseChannelService.replaceExposures(binding.teamClusterId, event.exposures);
                return;

            case 'runtime-progress':
                return;
        }
    }
}

export default new TeamClusterDaemonEventRouter();
