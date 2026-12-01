import { AI_TOOL_CONTROLLERS } from '@core/bootstrap/ai-tools';
import { startRuntimeStateMaintenance, stopRuntimeStateMaintenance } from '@core/bootstrap/runtime-state-maintenance';
import { startTempStorageLifecycle } from '@core/bootstrap/start-temp-storage-lifecycle';
import toolRegistry from '@modules/ai/services/tools/ToolRegistry';
import { ClusterTransferRunner } from '@modules/cluster/services/transfer/ClusterTransferRunner';
import scriptingJupyterProxyService from '@modules/scripting/services/ScriptingJupyterProxyService';
import trajectoryCloneRunner from '@modules/trajectory/services/trajectory/TrajectoryCloneRunner';
import logger from '@shared/logger';
import { readNumberEnv } from '@shared/utilities/env';
import { writeUpgradeError } from '@shared/utilities/proxy-relay';
import websocket from '@fastify/websocket';
import type { AppRuntime } from '../../app';
import type { FastifyInstance } from 'fastify';
import { EventEmitter } from 'node:events';
import type http from 'node:http';
import type { RequestListener } from 'node:http';

const SHUTDOWN_GRACE_PERIOD = readNumberEnv('SERVER_SHUTDOWN_GRACE_PERIOD', 1000);
const SHUTDOWN_FORCE_EXIT_TIMEOUT = readNumberEnv('SERVER_SHUTDOWN_FORCE_EXIT_TIMEOUT', 5000);

// Readable's frame limit when a channel sets none; the browser and daemon channels set their own.
const GATEWAY_MAX_PAYLOAD_BYTES = 1024 * 1024;

// The Jupyter proxy takes /api/jupyter, and every other upgrade is Readable's gateways', through
// @fastify/websocket, which answers a path no gateway serves itself. It listens on its own emitter,
// not the http server, so it never also answers an upgrade the proxy took.
const routeUpgrades = async (app: FastifyInstance): Promise<void> => {
    const gatewayUpgrades = new EventEmitter();
    await app.register(websocket, {
        options: {
            maxPayload: GATEWAY_MAX_PAYLOAD_BYTES,
            server: gatewayUpgrades as unknown as http.Server
        }
    });

    app.server.on('upgrade', (request, socket, head) => {
        if (!scriptingJupyterProxyService.isJupyterRequest(request)) {
            gatewayUpgrades.emit('upgrade', request, socket, head);
            return;
        }

        scriptingJupyterProxyService.handleUpgrade(request, socket, head).catch((error: unknown) => {
            logger.error(`@server: jupyter upgrade failed: ${error instanceof Error ? error.message : String(error)}`);
            writeUpgradeError(socket, 500, 'WebSocket upgrade failed');
        });
    });
};

// JupyterLab's HTTP requests skip Fastify, as its upgrades do: their bodies (notebook saves, uploads)
// stream through unread, and none of the API's own headers, its CSP above all, reach JupyterLab's
// pages. Fastify answers through the server's 'request' listener, so this one goes in front of it.
const routeJupyterRequests = (app: FastifyInstance): void => {
    const fastifyListeners = app.server.listeners('request') as RequestListener[];
    app.server.removeAllListeners('request');

    app.server.on('request', (request: http.IncomingMessage, response: http.ServerResponse) => {
        if (scriptingJupyterProxyService.isJupyterRequest(request)) {
            void scriptingJupyterProxyService.handleHttp(request, response);
            return;
        }

        for (const listener of fastifyListeners) listener(request, response);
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
            routeJupyterRequests(app);

            app.addHook('onReady', async () => {
                clusterTransferRunner.start();
                trajectoryCloneRunner.start();
            });

            app.addHook('preClose', async () => {
                logger.info('@server: shutdown started');
                boundShutdown(app);
                clusterTransferRunner.stop();
                trajectoryCloneRunner.stop();
                stopRuntimeStateMaintenance();
            });
        },
        afterDatabase: async () => {
            startRuntimeStateMaintenance();
        }
    };
};
