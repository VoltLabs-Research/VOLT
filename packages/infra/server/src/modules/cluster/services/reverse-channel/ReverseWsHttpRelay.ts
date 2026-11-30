import logger from '@shared/logger';
import type { TeamClusterReverseWebSocketStream } from '@modules/cluster/services/reverse-channel/TeamClusterReverseWebSocket';
import teamClusterReverseChannelService from '@modules/cluster/services/reverse-channel/TeamClusterReverseChannelService';
import {
    normalizeWebSocketCloseCode,
    normalizeWebSocketPayload,
    writeUpgradeError
} from '@shared/utilities/proxy-relay';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer } from 'ws';

interface ReverseWsWebSocketUpgradeOptions {
    teamClusterId: string;
    request: IncomingMessage;
    socket: Duplex;
    head: Buffer;
    upstreamWebSocketUrl: string;
    requestedProtocols?: string[];
}

class ReverseWsHttpRelay {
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
