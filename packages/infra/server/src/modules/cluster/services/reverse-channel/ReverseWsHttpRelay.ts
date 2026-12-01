import logger from '@shared/logger';
import type { TeamClusterReverseWebSocketStream } from '@modules/cluster/services/reverse-channel/TeamClusterReverseWebSocket';
import teamClusterReverseChannelService from '@modules/cluster/services/reverse-channel/TeamClusterReverseChannelService';
import {
    normalizeWebSocketCloseCode,
    normalizeWebSocketPayload,
    writeUpgradeError
} from '@shared/utilities/proxy-relay';
import http from 'node:http';
import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';
import { TEAM_CLUSTER_SERVICE_EXPOSURE, type TeamClusterServiceExposure } from '@voltstack/daemon-cluster-client';

interface ReverseWsHttpProxyOptions {
    teamClusterId: string;
    exposure: TeamClusterServiceExposure;
    req: IncomingMessage;
    res: ServerResponse;
    rewrittenUrl: string;
    onError: (error: Error) => void;
}

// Headers that describe one hop's connection, not the message, and stop at the proxy.
const HOP_HEADERS = new Set([
    'connection',
    'keep-alive',
    'proxy-authenticate',
    'proxy-authorization',
    'proxy-connection',
    'te',
    'trailer',
    'transfer-encoding',
    'upgrade'
]);

const withoutHopHeaders = (headers: IncomingHttpHeaders): IncomingHttpHeaders => Object.fromEntries(
    Object.entries(headers).filter(([name]) => !HOP_HEADERS.has(name))
);

const appended = (previous: string | string[] | undefined, value: string): string =>
    [previous, value].flat().filter(Boolean).join(', ');

// The target's own Host, as Jupyter checks it, and who asked through which proxy, as X-Forwarded-*.
const forwardedHeaders = (req: IncomingMessage, host: string): IncomingHttpHeaders => ({
    ...withoutHopHeaders(req.headers),
    host,
    'x-forwarded-for': appended(req.headers['x-forwarded-for'], req.socket.remoteAddress ?? ''),
    'x-forwarded-host': appended(req.headers['x-forwarded-host'], req.headers.host ?? ''),
    'x-forwarded-proto': appended(req.headers['x-forwarded-proto'], (req.socket as { encrypted?: boolean }).encrypted ? 'https' : 'http')
});

interface ReverseWsWebSocketUpgradeOptions {
    teamClusterId: string;
    request: IncomingMessage;
    socket: Duplex;
    head: Buffer;
    upstreamWebSocketUrl: string;
    requestedProtocols?: string[];
}

class ReverseWsHttpRelay {
    // Each request gets its own tunnel to the exposure, closed once the response ends. The request
    // goes upstream as it came, body streamed, under the rewritten path and the target's own host.
    async proxyHttp(options: ReverseWsHttpProxyOptions): Promise<void> {
        const tunnel = await teamClusterReverseChannelService.openTunnel(options.teamClusterId, {
            exposureId: options.exposure.id,
            accessMode: TEAM_CLUSTER_SERVICE_EXPOSURE.AccessMode.Http
        });
        const { req, res, exposure } = options;
        let settled = false;

        const settle = (error?: Error): void => {
            if (settled) {
                return;
            }

            settled = true;
            tunnel.destroy();
            if (error) options.onError(error);
        };

        const upstream = http.request({
            host: exposure.targetHost,
            port: exposure.targetPort,
            method: req.method,
            path: options.rewrittenUrl,
            headers: forwardedHeaders(req, `${exposure.targetHost}:${exposure.targetPort}`),
            createConnection: () => tunnel
        }, (upstreamResponse) => {
            res.writeHead(upstreamResponse.statusCode ?? 502, upstreamResponse.statusMessage, withoutHopHeaders(upstreamResponse.headers));
            upstreamResponse.pipe(res);
            upstreamResponse.once('end', () => settle());
            upstreamResponse.once('error', settle);
        });

        upstream.once('error', settle);
        req.once('aborted', () => upstream.destroy());
        res.once('close', () => {
            upstream.destroy();
            settle();
        });

        req.pipe(upstream);
    }

    async proxyWebSocketUpgrade(options: ReverseWsWebSocketUpgradeOptions): Promise<void> {
        const upstreamWebSocket = await teamClusterReverseChannelService.attachWebSocket(
            options.teamClusterId,
            options.upstreamWebSocketUrl,
            options.requestedProtocols
        );
        const negotiatedProtocol = upstreamWebSocket.protocol || undefined;
        let upgradeSettled = false;

        const cleanupPendingUpgrade = (): void => {
            upstreamWebSocket.removeAllListeners('error');
            upstreamWebSocket.removeAllListeners('end');
            options.socket.off('close', onClientSocketCloseBeforeReady);
        };

        const finalizePendingUpgrade = (): boolean => {
            if (upgradeSettled) {
                return false;
            }

            upgradeSettled = true;
            cleanupPendingUpgrade();
            return true;
        };

        const failPendingUpgrade = (statusCode: number, message: string, error?: Error): void => {
            if (!finalizePendingUpgrade()) {
                return;
            }

            logger.warn(`Reverse-WS websocket upgrade failed before client handshake statusCode=${statusCode} upstreamError=${error?.message}`);

            upstreamWebSocket.destroy();
            writeUpgradeError(options.socket, statusCode, message);
        };

        const onClientSocketCloseBeforeReady = (): void => {
            if (!finalizePendingUpgrade()) {
                return;
            }

            upstreamWebSocket.destroy();
        };

        upstreamWebSocket.on('error', (error) => {
            failPendingUpgrade(502, error.message || 'Upstream WebSocket connection failed', error);
        });
        upstreamWebSocket.on('end', (payload) => {
            failPendingUpgrade(502, payload.message || 'Upstream WebSocket connection failed');
        });
        options.socket.once('close', onClientSocketCloseBeforeReady);

        this.completeClientWebSocketUpgrade(options.request, options.socket, options.head, (webSocket) => {
            if (!finalizePendingUpgrade()) {
                webSocket.close(1011, 'WebSocket upgrade already settled');
                return;
            }

            this.bindReverseChannelWebSocketProxy(webSocket, upstreamWebSocket);
        }, negotiatedProtocol);
    }

    private completeClientWebSocketUpgrade(
        request: IncomingMessage,
        socket: Duplex,
        head: Buffer,
        onReady: (webSocket: WebSocket) => void,
        negotiatedProtocol?: string
    ): void {
        const webSocketServer = new WebSocketServer({
            noServer: true,
            handleProtocols: negotiatedProtocol
                ? () => negotiatedProtocol
                : undefined
        });
        webSocketServer.handleUpgrade(request, socket, head, onReady);
    }

    private bindReverseChannelWebSocketProxy(
        webSocket: WebSocket,
        upstreamWebSocket: TeamClusterReverseWebSocketStream
    ): void {
        upstreamWebSocket.on('data', ({ data, isBinary }) => {
            if (webSocket.readyState !== WebSocket.OPEN) {
                return;
            }

            webSocket.send(data, {
                binary: isBinary
            });
        });
        upstreamWebSocket.on('end', ({ code, message }) => {
            if (webSocket.readyState === WebSocket.CLOSING || webSocket.readyState === WebSocket.CLOSED) {
                return;
            }

            const normalizedCloseCode = normalizeWebSocketCloseCode(code);
            if (normalizedCloseCode === undefined) {
                webSocket.close();
                return;
            }

            webSocket.close(normalizedCloseCode, message || undefined);
        });
        upstreamWebSocket.on('error', (error) => {
            logger.warn(`Reverse-channel websocket failed upstreamError=${error.message}`);

            if (webSocket.readyState === WebSocket.CLOSING || webSocket.readyState === WebSocket.CLOSED) {
                return;
            }

            webSocket.close(1011, 'Remote websocket failed');
        });

        webSocket.on('message', (data, isBinary) => {
            const payload = normalizeWebSocketPayload(data);
            upstreamWebSocket.send(payload, isBinary);
        });
        webSocket.on('close', () => {
            upstreamWebSocket.destroy();
        });
        webSocket.on('error', () => {
            upstreamWebSocket.destroy();
        });
    }
}

export default new ReverseWsHttpRelay();
