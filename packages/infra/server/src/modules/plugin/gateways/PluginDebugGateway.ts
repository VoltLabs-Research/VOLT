import teamClusterDaemonClient from '@modules/cluster/services/team-cluster/TeamClusterDaemonClient';
import PluginEntity from '@modules/plugin/models/Plugin';
import { toPluginLike } from '@modules/plugin/services/plugin/PluginQueries';
import type { Plugin } from '@modules/plugin/contracts/plugin';
import { PluginStatus } from '@volt/contracts/modules/plugin/enums';
import Workflow from '@modules/plugin/models/plugin/workflow/Workflow';
import pluginDependencyResolverService from '@modules/plugin/services/plugin/PluginDependencyResolverService';
import workflowValidatorService, { WorkflowValidationMode } from '@modules/plugin/services/plugin/WorkflowValidatorService';
import pluginDebugSessionRegistry from '@modules/plugin/services/PluginDebugSessionRegistryService';
import { OnDisconnect, OnMessage, OnShutdown, Payload } from '@pollium/readable/gateway/Gateway';
import { Connection } from '@pollium/readable/gateway/Connection';
import { BrowserChannel, BrowserGateway, type BrowserConnection } from '@shared/realtime/browser-channel';
import teamClusterSelectionService from '@modules/cluster/services/team-cluster/TeamClusterSelectionService';
import logger from '@shared/logger';

import TrajectoryEntity from '@modules/trajectory/models/Trajectory';
import { getTrajectoryFrames, toFlatTrajectoryFrame } from '@modules/trajectory/services/trajectory/TrajectoryReader';
import type { IWorkflow } from '@volt/contracts/modules/plugin/workflow';
import { sanitizeVisibleArgumentConfig } from '@volt/contracts/modules/plugin/arguments';
import { DaemonCommand } from '@volt/contracts/modules/cluster/daemon-commands';
import type { NestedPluginDefinition } from '@volt/contracts/modules/analysis/daemon';
import type {
    DebugNodeResult,
    DebugStartResult,
    DebugStepResult,
    DebugContinueResult,
    DebugStartRequest
} from '@volt/contracts/modules/plugin/debug';

interface DebugStartPayload {
    pluginId: string;
    trajectoryId: string;
    timestep: number;
    config: Record<string, unknown>;
    workflow?: IWorkflow;
}

interface DebugSessionPayload {
    sessionId: string;
}

const buildNestedPluginDefinition = (plugin: Plugin): NestedPluginDefinition => ({
    pluginId: plugin.id,
    workflow: plugin.props.workflow.props
});

const createRuntimePlugin = (plugin: Plugin, workflow: IWorkflow): Plugin => ({
    _id: plugin.id,
    id: plugin.id,
    props: {
        ...plugin.props,
        workflow: new Workflow(plugin.id, workflow),
        status: plugin.props.status ?? PluginStatus.DRAFT
    }
});

// Steps a plugin's workflow on the team's compute cluster, one node at a time. Every frame goes to the
// tab that started the session; the daemon's log chunks find it by its connection id, on this instance.
@BrowserChannel()
export default class PluginDebugGateway extends BrowserGateway{
    @OnShutdown()
    async shutdown(): Promise<void>{
        for (const [sessionId, entry] of pluginDebugSessionRegistry.listSessions()) {
            try {
                await teamClusterDaemonClient.command(entry.teamClusterId, DaemonCommand.DebugStop, { sessionId });
            } catch {
            }
        }
    }

    @OnDisconnect()
    disconnected(@Connection() connection: BrowserConnection): void{
        for (const [sessionId, entry] of pluginDebugSessionRegistry.unregisterSessionsOf(connection.id)) {
            teamClusterDaemonClient.command(entry.teamClusterId, DaemonCommand.DebugStop, { sessionId }).catch(() => {});
        }
    }

    @OnMessage('debug:start')
    async debugStart(@Connection() conn: BrowserConnection, @Payload() payload: DebugStartPayload): Promise<void>{
        try {
            const teamId = conn.data.currentTeamId;
            if (!teamId) {
                conn.send('debug:session:error', {
                    error: 'No team selected'
                });
                return;
            }

            const teamClusterId = await teamClusterSelectionService.resolveComputeClusterId(teamId);

            const pluginEntity = await PluginEntity.findOneBy({ id: payload.pluginId });
            const plugin = pluginEntity ? toPluginLike(pluginEntity) : null;
            if (!plugin) {
                conn.send('debug:session:error', {
                    error: 'Plugin not found'
                });
                return;
            }
            const workflow = payload.workflow ?? plugin.props.workflow.props;
            const workflowValidation = await workflowValidatorService.validate(
                workflow,
                plugin.id,
                WorkflowValidationMode.Strict
            );
            if (!workflowValidation.isValid) {
                conn.send('debug:session:error', {
                    error: workflowValidation.errors?.join('; ') || 'Workflow validation failed'
                });
                return;
            }
            const runtimePlugin = createRuntimePlugin(plugin, workflow);
            const runtimeArgumentsNode = runtimePlugin.props.workflow.props.nodes.find((node) => node.type === 'arguments');
            const runtimeArguments = runtimeArgumentsNode?.data.arguments?.arguments ?? [];
            const sanitizedConfig = sanitizeVisibleArgumentConfig(runtimeArguments, payload.config ?? {});

            const trajectory = await TrajectoryEntity.findOneBy({ id: payload.trajectoryId });
            if (!trajectory) {
                conn.send('debug:session:error', {
                    error: 'Trajectory not found'
                });
                return;
            }
            const storageClusterId = trajectory.storageClusterId;
            if (!storageClusterId) {
                conn.send('debug:session:error', {
                    error: 'Trajectory does not have a storage cluster assigned'
                });
                return;
            }
            const pluginReferenceValidation = await pluginDependencyResolverService.validateArgumentPluginReferenceExecutions(
                runtimePlugin,
                sanitizedConfig
            );
            if (pluginReferenceValidation.errors.length > 0) {
                conn.send('debug:session:error', {
                    error: pluginReferenceValidation.errors.join('; ')
                });
                return;
            }
            const dependencyResolution = await pluginDependencyResolverService.collectTransitivePublishedDependencies(runtimePlugin);
            if (dependencyResolution.errors.length > 0) {
                conn.send('debug:session:error', {
                    error: dependencyResolution.errors.join('; ')
                });
                return;
            }

            const runtimePlugins = pluginReferenceValidation.plugins;
            const runtimeDependencyResolution = await pluginDependencyResolverService.collectTransitivePublishedDependenciesForPlugins(
                runtimePlugins
            );
            if (runtimeDependencyResolution.errors.length > 0) {
                conn.send('debug:session:error', {
                    error: runtimeDependencyResolution.errors.join('; ')
                });
                return;
            }
            const nestedPlugins = Array.from(new Map(
                [...dependencyResolution.dependencies, ...runtimePlugins]
                    .concat(runtimeDependencyResolution.dependencies)
                    .map((candidate) => [candidate.id, candidate])
            ).values()).map(buildNestedPluginDefinition);

            const trajectoryFrames = (await getTrajectoryFrames(payload.trajectoryId)).map(toFlatTrajectoryFrame);

            const response = await teamClusterDaemonClient.command<DebugStartResult>(
                teamClusterId,
                DaemonCommand.DebugStart,
                {
                    workflow,
                    trajectoryId: payload.trajectoryId,
                    trajectoryFrames,
                    pluginId: payload.pluginId,
                    teamId,
                    storageClusterId,
                    nestedPlugins,
                    config: sanitizedConfig,
                    timestep: payload.timestep
                } satisfies DebugStartRequest
            );

            pluginDebugSessionRegistry.registerSession(response.sessionId, {
                connectionId: conn.id,
                teamClusterId
            });

            conn.send('debug:session:created', {
                sessionId: response.sessionId,
                executionOrder: response.executionOrder,
                forEachNodeId: response.forEachNodeId,
                totalIterations: response.totalIterations
            });

            if (response.firstNode) {
                conn.send('debug:node:started', {
                    sessionId: response.sessionId,
                    nodeId: response.firstNode.nodeId,
                    nodeType: response.firstNode.nodeType,
                    index: response.firstNode.index,
                    total: response.firstNode.total
                });
            }

            logger.info(`@plugin-debug-socket: session ${response.sessionId} created for plugin ${payload.pluginId}`);
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : 'Failed to start debug session';
            logger.error(`@plugin-debug-socket: debug:start failed`);
            conn.send('debug:session:error', { error: message });
        }
    }

    @OnMessage('debug:step')
    async debugStep(@Connection() conn: BrowserConnection, @Payload() payload: DebugSessionPayload): Promise<void>{
        const teamClusterId = this.resolveOwnedSessionTeamClusterId(conn, payload.sessionId);
        if (teamClusterId === null) {
            return;
        }

        try {
            const response = await teamClusterDaemonClient.command<DebugStepResult>(
                teamClusterId,
                DaemonCommand.DebugStep,
                { sessionId: payload.sessionId }
            );

            if (response.result) {
                this.emitNodeResult(conn, payload.sessionId, response.result);
            }

            if (response.hasMore && response.nextNode) {
                conn.send('debug:node:started', {
                    sessionId: payload.sessionId,
                    nodeId: response.nextNode.nodeId,
                    nodeType: response.nextNode.nodeType,
                    index: response.nextNode.index,
                    total: response.nextNode.total
                });
            } else if (!response.hasMore) {
                this.emitSessionCompleted(conn, payload.sessionId);
            }
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : 'Step execution failed';
            logger.error(`@plugin-debug-socket: debug:step failed`);
            pluginDebugSessionRegistry.unregisterSession(payload.sessionId);
            conn.send('debug:session:error', {
                sessionId: payload.sessionId,
                error: message
            });
        }
    }

    @OnMessage('debug:continue')
    async debugContinue(@Connection() conn: BrowserConnection, @Payload() payload: DebugSessionPayload): Promise<void>{
        const teamClusterId = this.resolveOwnedSessionTeamClusterId(conn, payload.sessionId);
        if (teamClusterId === null) {
            return;
        }

        try {
            const response = await teamClusterDaemonClient.command<DebugContinueResult>(
                teamClusterId,
                DaemonCommand.DebugContinue,
                { sessionId: payload.sessionId }
            );

            for (const result of response.results) {
                this.emitNodeResult(conn, payload.sessionId, result);
            }

            const lastResult = response.results[response.results.length - 1];
            if (!lastResult || lastResult.status !== 'error') {
                this.emitSessionCompleted(conn, payload.sessionId);
            }
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : 'Continue execution failed';
            logger.error(`@plugin-debug-socket: debug:continue failed`);
            pluginDebugSessionRegistry.unregisterSession(payload.sessionId);
            conn.send('debug:session:error', {
                sessionId: payload.sessionId,
                error: message
            });
        }
    }

    @OnMessage('debug:stop')
    async debugStop(@Connection() conn: BrowserConnection, @Payload() payload: DebugSessionPayload): Promise<void>{
        const entry = pluginDebugSessionRegistry.getSession(payload.sessionId);
        if (!entry || entry.connectionId !== conn.id) {
            return;
        }

        try {
            await teamClusterDaemonClient.command(
                entry.teamClusterId,
                DaemonCommand.DebugStop,
                { sessionId: payload.sessionId }
            );
        } catch {
        }

        pluginDebugSessionRegistry.unregisterSession(payload.sessionId);
        logger.info(`@plugin-debug-socket: session ${payload.sessionId} stopped by user`);
    }

    private resolveOwnedSessionTeamClusterId(conn: BrowserConnection, sessionId: string): string | null {
        const entry = pluginDebugSessionRegistry.getSession(sessionId);
        if (!entry || entry.connectionId !== conn.id) {
            conn.send('debug:session:error', {
                sessionId,
                error: 'Debug session not found'
            });
            return null;
        }

        return entry.teamClusterId;
    }

    private emitNodeResult(
        conn: BrowserConnection,
        sessionId: string,
        result: DebugNodeResult
    ): void {
        if (result.status === 'completed') {
            pluginDebugSessionRegistry.recordNodeRun(sessionId, result.durationMs);
            conn.send('debug:node:completed', {
                sessionId,
                nodeId: result.nodeId,
                nodeType: result.nodeType,
                output: result.output ?? {},
                nestedTrace: result.nestedTrace ?? [],
                durationMs: result.durationMs,
                index: 0,
                contextSnapshot: result.contextSnapshot
            });
        } else if (result.status === 'skipped') {
            conn.send('debug:node:skipped', {
                sessionId,
                nodeId: result.nodeId,
                nodeType: result.nodeType,
                reason: result.reason ?? 'Skipped',
                nestedTrace: result.nestedTrace ?? []
            });
        } else if (result.status === 'error') {
            pluginDebugSessionRegistry.unregisterSession(sessionId);
            conn.send('debug:node:error', {
                sessionId,
                nodeId: result.nodeId,
                nodeType: result.nodeType,
                error: result.error ?? 'Unknown error',
                stack: result.stack,
                nestedTrace: result.nestedTrace ?? []
            });
        }
    }

    private emitSessionCompleted(conn: BrowserConnection, sessionId: string): void {
        const session = pluginDebugSessionRegistry.unregisterSession(sessionId);
        conn.send('debug:session:completed', {
            sessionId,
            totalDuration: session?.runMs ?? 0
        });
    }
}
