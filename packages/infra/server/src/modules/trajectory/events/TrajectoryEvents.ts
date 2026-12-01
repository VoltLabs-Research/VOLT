import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import ClusterTransferJob from '@modules/cluster/models/ClusterTransferJob';
import StoragePlacement from '@modules/cluster/models/StoragePlacement';
import { StoragePlacementScopeType } from '@modules/cluster/contracts/storage-placement';
import objectGatewayClient from '@modules/cluster/services/object-gateway/TeamClusterObjectGatewayClient';
import teamJobMaintenanceService from '@modules/jobs/services/TeamJobMaintenanceService';
import SceneArtifact from '@modules/trajectory/models/SceneArtifact';
import {
    getTrajectoryStorageCleanupTargets,
    type TrajectoryStorageCleanupTarget
} from '@shared/utilities/trajectory-storage-cleanup-prefixes';
import logger from '@shared/logger';

@DefineEventGroup('trajectory')
export default class TrajectoryEvents {
    // Jobs first: a job still running could write into the storage deleted right after it.
    @Event('deleted')
    async cleanupDeletedTrajectory(payload: EventMap['trajectory.deleted']) {
        try {
            await teamJobMaintenanceService.cleanupDeletedTrajectory(payload);
        } catch (error) {
            logger.warn(
                error,
                `[TrajectoryEvents] Failed to purge runtime state for trajectory ${payload.trajectoryId}`
            );
        }

        await this.#cleanupStorage(payload);
    }

    // A plugin exposure is a scene artifact of the trajectory, so it goes with it.
    @Event('deleted')
    async deletePluginExposures({ trajectoryId }: EventMap['trajectory.deleted']) {
        await SceneArtifact.delete({
            trajectory: trajectoryId,
            sourceType: 'plugin-exposure'
        });
    }

    async #cleanupStorage({ trajectoryId, storageClusterId }: EventMap['trajectory.deleted']): Promise<void> {
        const targets = getTrajectoryStorageCleanupTargets(trajectoryId);

        if (!storageClusterId) {
            logger.warn(
                `[TrajectoryEvents] Skipping storage cleanup for trajectory ${trajectoryId} because no storage cluster is assigned`
            );
        }

        await Promise.all([
            storageClusterId
                ? this.#cleanupRemoteStorage(storageClusterId, targets)
                : Promise.resolve(),
            StoragePlacement.delete({
                scopeType: StoragePlacementScopeType.Trajectory,
                scopeId: trajectoryId
            }),
            ClusterTransferJob.delete({
                scopeType: StoragePlacementScopeType.Trajectory,
                scopeId: trajectoryId
            })
        ]);
    }

    async #cleanupRemoteStorage(teamClusterId: string, targets: TrajectoryStorageCleanupTarget[]): Promise<void> {
        const results = await Promise.allSettled(
            targets.map((target) => objectGatewayClient.deleteByPrefix(
                teamClusterId,
                target.bucket,
                target.prefix
            ))
        );

        results.forEach((result, index) => {
            if (result.status === 'fulfilled') {
                return;
            }

            const target = targets[index];
            logger.warn(
                result.reason,
                `[TrajectoryEvents] Failed to delete team cluster ${teamClusterId} storage prefix ${target.bucket}/${target.prefix}`
            );
        });
    }
}
