import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import teamClusterDaemonClient from '@modules/cluster/services/team-cluster/TeamClusterDaemonClient';
import TeamCluster from '@modules/cluster/models/TeamCluster';
import storagePlacementService from '@modules/cluster/services/storage/StoragePlacementService';
import SceneArtifact from '@modules/trajectory/models/SceneArtifact';
import logger from '@shared/logger';
import { DaemonCommand } from '@volt/contracts/modules/cluster/daemon-commands';
import type { PluginWarmupRequest, PluginWarmupResult } from '@volt/contracts/modules/plugin/daemon';

@DefineEventGroup('plugin')
export default class PluginEvents {
    @Event('deleted')
    async deletePluginExposures({ pluginId }: EventMap['plugin.deleted']) {
        await SceneArtifact.delete({
            plugin: pluginId,
            sourceType: 'plugin-exposure'
        });
    }

    @Event('published')
    async warmupPluginBinaries(payload: EventMap['plugin.published']) {
        const { pluginId, teamId, binaryObjectPath, requirementsFile, entrypointScript, binaryHash } = payload;

        if (!binaryObjectPath || requirementsFile === undefined) {
            logger.debug({ pluginId }, '@plugin-published-event-handler: skipping warmup, plugin has no python binary');
            return;
        }

        const teamClusters = await TeamCluster.findBy({ team: teamId });

        if (!teamClusters.length) {
            logger.info({
                pluginId,
                teamId
            }, '@plugin-published-event-handler: no clusters attached to team yet');
            return;
        }

        const warmupPayload: PluginWarmupRequest = {
            pluginId,
            binaryObjectPath,
            requirementsFile,
            entrypointScript,
            expectedHash: binaryHash,
            ownerClusterId: (await storagePlacementService.ensurePlacement('plugin-binary', pluginId)).props.primaryClusterId
        };

        await Promise.allSettled(teamClusters.map(async (cluster) => {
            try {
                const response = await teamClusterDaemonClient.command<PluginWarmupResult>(
                    cluster.id,
                    DaemonCommand.PluginWarmup,
                    warmupPayload,
                    {
                        timeoutClass: 'long-running-control-plane',
                        retryClass: 'idempotent-command'
                    }
                );
                logger.info(
                    {
                        pluginId,
                        teamClusterId: cluster.id,
                        queued: response.queued,
                        warmupJobId: response.jobId
                    },
                    '@plugin-published-event-handler: plugin warmup queued'
                );
            } catch (error: unknown) {
                logger.warn(
                    {
                        err: error,
                        pluginId,
                        teamClusterId: cluster.id
                    },
                    '@plugin-published-event-handler: failed to enqueue plugin warmup'
                );
            }
        }));
    }
}
