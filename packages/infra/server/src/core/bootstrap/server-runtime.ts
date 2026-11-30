import { AI_TOOL_CONTROLLERS } from '@core/bootstrap/ai-tools';
import { startRuntimeStateMaintenance, stopRuntimeStateMaintenance } from '@core/bootstrap/runtime-state-maintenance';
import { startTempStorageLifecycle } from '@core/bootstrap/start-temp-storage-lifecycle';
import aiChatSocketModule from '@modules/ai/socket/AIChatSocketModule';
import toolRegistry from '@modules/ai/services/tools/ToolRegistry';
import analysisLogSocketModule from '@modules/analysis/socket/AnalysisLogSocketModule';
import { ClusterTransferRunner } from '@modules/cluster/services/transfer/ClusterTransferRunner';
import teamClusterSocketModule from '@modules/cluster/socket/TeamClusterSocketModule';
import pluginDebugSocketModule from '@modules/plugin/socket/PluginDebugSocketModule';
import scriptingJupyterProxyService from '@modules/scripting/services/ScriptingJupyterProxyService';
import socketGateway from '@modules/socket/socket/SocketGateway';
import { socketModules } from '@modules/socket/socket/socket-modules';
import teamJobsSocketModule from '@modules/team/socket/team/TeamJobsSocketModule';
import teamPresenceSocketModule from '@modules/team/socket/team-member/TeamPresenceSocketModule';
import trajectoryCloneRunner from '@modules/trajectory/services/trajectory/TrajectoryCloneRunner';
import canvasWorkspaceSocketModule from '@modules/trajectory/socket/CanvasWorkspaceSocketModule';
import trajectoryPresenceSocketModule from '@modules/trajectory/socket/TrajectoryPresenceSocketModule';
import whiteboardSocketModule from '@modules/whiteboards/socket/WhiteboardSocketModule';
import logger from '@shared/logger';
import { readNumberEnv } from '@shared/utilities/env';
import { writeUpgradeError } from '@shared/utilities/proxy-relay';
import websocket from '@fastify/websocket';
import type { AppRuntime } from '../../app';
import type { FastifyInstance } from 'fastify';
import { EventEmitter } from 'node:events';

const SHUTDOWN_GRACE_PERIOD = readNumberEnv('SERVER_SHUTDOWN_GRACE_PERIOD', 1000);
const SHUTDOWN_FORCE_EXIT_TIMEOUT = readNumberEnv('SERVER_SHUTDOWN_FORCE_EXIT_TIMEOUT', 5000);

const SOCKET_MODULES = [
    teamClusterSocketModule,
    canvasWorkspaceSocketModule,
    trajectoryPresenceSocketModule,
    teamJobsSocketModule,
    teamPresenceSocketModule,
    whiteboardSocketModule,
    aiChatSocketModule,
    pluginDebugSocketModule,
    analysisLogSocketModule,
    ...socketModules
];

const isSocketIoRequest = (url: string): boolean => url.startsWith('/socket.io/') || url.startsWith('/socket.io?');

// Readable's frame limit when a channel sets none; the daemon channel sets its own.
const GATEWAY_MAX_PAYLOAD_BYTES = 1024 * 1024;

// socket.io takes its own upgrades and the Jupyter proxy takes /api/jupyter; everything else goes to
// the Readable gateways. @fastify/websocket listens on its own emitter, not the http server, so it
// never also answers an upgrade one of the others took.
const routeUpgrades = async (app: FastifyInstance): Promise<void> => {
    const gatewayUpgrades = new EventEmitter();
    await app.register(websocket, {
 options: {
 maxPayload: GATEWAY_MAX_PAYLOAD_BYTES, server: gatewayUpgrades as never 
} 
});

    app.server.on('upgrade', (request, socket, head) => {
        if (isSocketIoRequest(request.url ?? '')) return;

        if (!scriptingJupyterProxyService.isJupyterUpgradeRequest(request)) {
            gatewayUpgrades.emit('upgrade', request, socket, head);
            return;
        }

        scriptingJupyterProxyService.handleUpgrade(request, socket, head).catch((error: unknown) => {
            logger.error(`@server: jupyter upgrade failed: ${error instanceof Error ? error.message : String(error)}`);
            writeUpgradeError(socket, 500, 'WebSocket upgrade failed');
        });
    });
};

// A request still streaming when the server stops gets the grace period, then its connection is cut;
// a shutdown that hangs past the force timeout exits anyway.
const boundShutdown = (app: FastifyInstance): void => {
    setTimeout(() => app.server.closeAllConnections(), SHUTDOWN_GRACE_PERIOD).unref();
    setTimeout(() => {
        logger.error(`@server: forced shutdown timeout reached timeoutMs=${SHUTDOWN_FORCE_EXIT_TIMEOUT}`);
        process.exit(1);
    }, SHUTDOWN_FORCE_EXIT_TIMEOUT).unref();
};

export const serverRuntime = (): AppRuntime => {
    const clusterTransferRunner = new ClusterTransferRunner();

    return {
        plugins: async (app) => {
            toolRegistry.register(AI_TOOL_CONTROLLERS);
            await startTempStorageLifecycle();
            await routeUpgrades(app);

            for (const module of SOCKET_MODULES) {
                socketGateway.register(module);
            }

            app.addHook('onReady', async () => {
                await socketGateway.initialize(app.server);
                clusterTransferRunner.start();
                trajectoryCloneRunner.start();
                logger.info('@server: SocketGateway ready');
            });

            app.addHook('preClose', async () => {
                logger.info('@server: shutdown started');
                boundShutdown(app);
                clusterTransferRunner.stop();
                trajectoryCloneRunner.stop();
                stopRuntimeStateMaintenance();
                await socketGateway.close();
            });
        },
        afterDatabase: async () => {
            startRuntimeStateMaintenance();
        }
    };
};
