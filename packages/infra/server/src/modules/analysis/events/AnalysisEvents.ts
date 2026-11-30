import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import analysisExecutionLogService from '@modules/analysis/services/AnalysisExecutionLogService';
import ClusterTransferJob from '@modules/cluster/models/ClusterTransferJob';
import StoragePlacement from '@modules/cluster/models/StoragePlacement';
import { StoragePlacementScopeType } from '@modules/cluster/contracts/storage-placement';
import objectGatewayClient from '@modules/cluster/services/object-gateway/TeamClusterObjectGatewayClient';
import teamClusterDaemonClient from '@modules/cluster/services/team-cluster/TeamClusterDaemonClient';
import teamJobMaintenanceService from '@modules/jobs/services/TeamJobMaintenanceService';
import SceneArtifact from '@modules/trajectory/models/SceneArtifact';
import { getAnalysisStorageCleanupTargets } from '@shared/utilities/storage-cleanup-prefixes';
import { getKeyValueStore } from '@shared/keyvalue/KeyValueStore';
import logger from '@shared/logger';
import { DaemonCommand } from '@volt/contracts/modules/cluster/daemon-commands';

const JOB_STATUS_KEY_PREFIX = 'jobs:status:';
const JOB_TOMBSTONE_KEY_PREFIX = 'jobs:removed:';

const DAEMON_LISTING_DOCUMENT_TYPES = ['listing', 'sub-listing'] as const;

@DefineEventGroup('analysis')
export default class AnalysisEvents{
    @Event('deleted')
    async purgeJobsAndArtifacts(payload: EventMap['analysis.deleted']){
        const { analysisId, teamId } = payload;

        try{
            await teamJobMaintenanceService.cleanupDeletedAnalysis(payload);
        }catch(error){
            logger.warn(error, `[AnalysisEvents] Failed to purge running jobs for analysis ${analysisId}`);
        }

        try{
            await this.#removeProjectedJobHistory(analysisId, teamId);
        }catch(error){
            logger.warn(error, `[AnalysisEvents] Failed to remove projected job history for analysis ${analysisId}`);
        }

        try{
            await analysisExecutionLogService.clearRuntimeState(analysisId);
        }catch(error){
            logger.warn(error, `[AnalysisEvents] Failed to remove runtime frame logs for analysis ${analysisId}`);
        }

        await SceneArtifact.delete({ analysis: analysisId });
    }

    @Event('deleted')
    async cleanupStorage({ analysisId, trajectoryId, teamClusterId }: EventMap['analysis.deleted']){
        const targets = getAnalysisStorageCleanupTargets(trajectoryId, analysisId);

        if(!teamClusterId){
            logger.warn(
                `[AnalysisEvents] Skipping storage cleanup for analysis ${analysisId} because no storage cluster is assigned`
            );
        }

        await Promise.all([
            teamClusterId ? this.#deleteRemotePrefixes(teamClusterId, targets) : Promise.resolve(),
            StoragePlacement.delete({
                scopeType: StoragePlacementScopeType.Analysis,
                scopeId: analysisId
            }),
            ClusterTransferJob.delete({
                scopeType: StoragePlacementScopeType.Analysis,
                scopeId: analysisId
            })
        ]);
    }

    @Event('deleted')
    async purgeDaemonListings({ analysisId, teamClusterId }: EventMap['analysis.deleted']){
        if(!teamClusterId){
            return;
        }

        for(const documentType of DAEMON_LISTING_DOCUMENT_TYPES){
            try{
                await teamClusterDaemonClient.command(teamClusterId, DaemonCommand.PluginTransferListingsPurge, {
                    analysisIds: [analysisId],
                    documentType
                });
            }catch(error){
                logger.warn(
                    error,
                    `[AnalysisEvents] Failed to purge ${documentType} rows for analysis ${analysisId} on cluster ${teamClusterId}`
                );
            }
        }
    }

    async #deleteRemotePrefixes(
        teamClusterId: string,
        targets: ReturnType<typeof getAnalysisStorageCleanupTargets>
    ): Promise<void>{
        const results = await Promise.allSettled(
            targets.map((target) => objectGatewayClient.deleteByPrefix(teamClusterId, target.bucket, target.prefix))
        );

        results.forEach((result, index) => {
            if(result.status === 'rejected'){
                const target = targets[index];
                logger.warn(
                    result.reason,
                    `[AnalysisEvents] Failed to delete team cluster ${teamClusterId} storage prefix ${target.bucket}/${target.prefix}`
                );
            }
        });
    }

    async #removeProjectedJobHistory(analysisId: string, teamId: string): Promise<void>{
        const projectedAnalysisJobsKey = `analysis:${analysisId}:projected-jobs`;
        const terminalReceiptSetKey = `daemon-analysis:${analysisId}:terminal-keys`;

        await getKeyValueStore().transaction(async (store) => {
            const [jobIds, terminalKeys] = await Promise.all([
                store.setMembers(projectedAnalysisJobsKey),
                store.setMembers(terminalReceiptSetKey)
            ]);

            await store.delete([
                `daemon-analysis:${analysisId}:remaining`,
                `daemon-analysis:${analysisId}:failed`,
                ...jobIds.flatMap((jobId) => [
                    `${JOB_STATUS_KEY_PREFIX}${jobId}`,
                    `${JOB_TOMBSTONE_KEY_PREFIX}${jobId}`
                ]),
                ...terminalKeys
            ]);

            await store.deleteSets([projectedAnalysisJobsKey, terminalReceiptSetKey]);

            if(teamId){
                await store.setRemove(`team:${teamId}:projected-jobs`, jobIds);
                await store.adjust(`team:${teamId}:projected-jobs:revision`, 1);
            }
        });
    }
}
