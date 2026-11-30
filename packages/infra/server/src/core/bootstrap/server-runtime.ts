import { AI_TOOL_CONTROLLERS } from '@core/bootstrap/ai-tools';
import { startRuntimeStateMaintenance, stopRuntimeStateMaintenance } from '@core/bootstrap/runtime-state-maintenance';
import { startTempStorageLifecycle } from '@core/bootstrap/start-temp-storage-lifecycle';
import toolRegistry from '@modules/ai/services/tools/ToolRegistry';
import { ClusterTransferRunner } from '@modules/cluster/services/transfer/ClusterTransferRunner';
import teamClusterSocketModule from '@modules/cluster/socket/TeamClusterSocketModule';
import scriptingJupyterProxyService from '@modules/scripting/services/ScriptingJupyterProxyService';
import socketGateway from '@modules/socket/socket/SocketGateway';
import trajectoryCloneRunner from '@modules/trajectory/services/trajectory/TrajectoryCloneRunner';
import logger from '@shared/logger';
import { readNumberEnv } from '@shared/utilities/env';
import { writeUpgradeError } from '@shared/utilities/proxy-relay';
import type { AppRuntime } from '../../app';
import websocket from '@fastify/websocket';
import type { FastifyInstance } from 'fastify';
import { EventEmitter } from 'node:events';
import type http from 'node:http';

const SHUTDOWN_GRACE_PERIOD = readNumberEnv('SERVER_SHUTDOWN_GRACE_PERIOD', 1000);
const SHUTDOWN_FORCE_EXIT_TIMEOUT = readNumberEnv('SERVER_SHUTDOWN_FORCE_EXIT_TIMEOUT', 5000);

// What the server hands an upgrade on: socket.io and @fastify/websocket each listen on one of their own,
// so neither answers (or destroys) an upgrade meant for the other.
class UpgradeTarget extends EventEmitter {
    close(callback?: () => void): void {
        callback?.();
    }
}

const asServer = (target: UpgradeTarget): http.Server => target as unknown as http.Server;

const isSocketIoRequest = (url: string): boolean => url.startsWith('/socket.io/') || url.startsWith('/socket.io?');

// The daemon link's socket.io takes /socket.io (temporary, until gw-daemon's gateway replaces it), the
// Jupyter proxy takes /api/jupyter, and every other upgrade is Readable's gateways', through
// @fastify/websocket, which answers a path no gateway serves itself.
const routeUpgrades = async (app: FastifyInstance, daemonSocketIo: UpgradeTarget): Promise<void> => {
    const gateways = new UpgradeTarget();
    await app.register(websocket, { options: { server: asServer(gateways) } });

    app.server.on('upgrade', (request, socket, head) => {
        if (isSocketIoRequest(request.url ?? '')) {
            daemonSocketIo.emit('upgrade', request, socket, head);
            return;
        }

        if (!scriptingJupyterProxyService.isJupyterUpgradeRequest(request)) {
            gateways.emit('upgrade', request, socket, head);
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
            const daemonSocketIo = new UpgradeTarget();
            await routeUpgrades(app, daemonSocketIo);
            socketGateway.register(teamClusterSocketModule);

            app.addHook('onReady', async () => {
                await socketGateway.initialize(asServer(daemonSocketIo));
                clusterTransferRunner.start();
                trajectoryCloneRunner.start();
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
