// WebSockets over the loopback network. The server side is the `ws` package API that
// @fastify/websocket and Readable's gateways drive (WebSocketServer.handleUpgrade and the
// per-connection socket); the client side is the browser WebSocket, which Readable's channels and
// GatewayClient construct. Frames are not encoded: each message crosses the channel as one string or
// ArrayBuffer, and a close carries its code and reason.
import { ownBytes } from './bytes';
import { EventEmitter } from 'events';
import { isLoopbackUrl } from './loopback';
import { CLOSED, CLOSING, CONNECTING, OPEN, postMessage, routedWebSocket, transferable } from './loopback-websocket';
import type { LoopbackChannelMessage } from './loopback';
import type { IncomingMessage, LoopbackSocket } from './http';

// A message to send as it crosses the channel; ws also takes a list of buffers.
const toTransferable = (data: unknown): string | ArrayBuffer => (Array.isArray(data)
    ? ownBytes(Buffer.concat(data as Buffer[])).buffer
    : transferable(data));

// The `ws` WebSocket a server handler receives.
export class ServerWebSocket extends EventEmitter {
    static readonly CONNECTING = CONNECTING;
    static readonly OPEN = OPEN;
    static readonly CLOSING = CLOSING;
    static readonly CLOSED = CLOSED;
    readonly CONNECTING = CONNECTING;
    readonly OPEN = OPEN;
    readonly CLOSING = CLOSING;
    readonly CLOSED = CLOSED;
    readyState = OPEN;
    readonly protocol: string;
    readonly extensions = '';
    readonly binaryType = 'nodebuffer';
    bufferedAmount = 0;
    readonly _socket: LoopbackSocket;
    private readonly channel: MessagePort;

    constructor(channel: MessagePort, socket: LoopbackSocket, protocol: string, maxPayload = 0){
        super();
        this.channel = channel;
        this._socket = socket;
        this.protocol = protocol;
        channel.onmessage = (event: MessageEvent<LoopbackChannelMessage>) => {
            const message = event.data;
            if(message.type === 'message'){
                const isBinary = typeof message.data !== 'string';
                const data = isBinary ? Buffer.from(message.data as ArrayBuffer) : Buffer.from(message.data as string);
                // As ws does, a message over the server's limit closes the socket with 1009.
                if(maxPayload > 0 && data.length > maxPayload){
                    this.close(1009, 'Max payload size exceeded');
                    return;
                }
                this.emit('message', data, isBinary);
            }else if(message.type === 'close' || message.type === 'error'){
                this.finish(message.type === 'close' ? message.code : 1006, message.type === 'close' ? message.reason : message.message);
            }
        };
    }

    send(data: unknown, optionsOrCallback?: unknown, maybeCallback?: (error?: Error) => void): void {
        const callback = typeof optionsOrCallback === 'function' ? optionsOrCallback as (error?: Error) => void : maybeCallback;
        if(this.readyState !== OPEN){
            callback?.(new Error('WebSocket is not open'));
            return;
        }
        postMessage(this.channel, toTransferable(data));
        // ws calls back once the frame is written, never during send().
        if(callback){
            queueMicrotask(() => callback());
        }
    }

    // The peer is this realm's own network, which is up while the channel is: every ping is answered.
    ping(): void {
        if(this.readyState === OPEN){
            queueMicrotask(() => this.emit('pong', Buffer.alloc(0)));
        }
    }

    pong(): void {}

    close(code = 1000, reason = ''): void {
        if(this.readyState >= CLOSING){
            return;
        }
        this.channel.postMessage({ type: 'close', code, reason } satisfies LoopbackChannelMessage);
        this.finish(code, reason);
    }

    terminate(): void {
        this.close(1006, '');
    }

    private finish(code: number, reason: string): void {
        if(this.readyState === CLOSED){
            return;
        }
        this.readyState = CLOSED;
        this.channel.close();
        this._socket.destroy();
        this.emit('close', code, Buffer.from(reason));
    }
}

interface WebSocketServerOptions {
    noServer?: boolean;
    maxPayload?: number;
    perMessageDeflate?: unknown;
    handleProtocols?: (protocols: Set<string>, request: IncomingMessage) => string | false;
}

// ws's default limit, 100 MiB.
const DEFAULT_MAX_PAYLOAD = 100 * 1024 * 1024;

export class WebSocketServer extends EventEmitter {
    readonly clients = new Set<ServerWebSocket>();
    // Read at each handleUpgrade, as ws does: Readable sets a channel's limit here for its handshake.
    readonly options: WebSocketServerOptions;

    constructor(options: WebSocketServerOptions = {}){
        super();
        this.options = { maxPayload: DEFAULT_MAX_PAYLOAD, ...options };
    }

    handleUpgrade(request: IncomingMessage, socket: LoopbackSocket, _head: Buffer, callback: (socket: ServerWebSocket, request: IncomingMessage) => void): void {
        const channel = (socket as LoopbackSocket & { loopbackChannel?: MessagePort }).loopbackChannel;
        if(!channel){
            socket.destroy();
            return;
        }
        const offered = new Set(String(request.headers['sec-websocket-protocol'] ?? '').split(',').map((value) => value.trim()).filter(Boolean));
        const chosen = this.options.handleProtocols ? this.options.handleProtocols(offered, request) : [...offered][0];
        const protocol = chosen || '';
        const webSocket = new ServerWebSocket(channel, socket, protocol, this.options.maxPayload ?? 0);
        this.clients.add(webSocket);
        webSocket.once('close', () => this.clients.delete(webSocket));
        channel.postMessage({ type: 'open', protocol } satisfies LoopbackChannelMessage);
        // ws hands the socket to the callback only; 'connection' is the caller's to emit.
        callback(webSocket, request);
    }

    shouldHandle(): boolean {
        return true;
    }

    close(callback?: () => void): void {
        for(const client of this.clients){
            client.terminate();
        }
        queueMicrotask(() => callback?.());
    }
}

// What `new WebSocket(url)` builds in a backend worker: loopback URLs go to the loopback network,
// anything else to the network.
export const WebSocketConstructor = routedWebSocket((url) => (isLoopbackUrl(url) ? url : null));

export { LoopbackWebSocket, routedWebSocket } from './loopback-websocket';

export const WebSocket = ServerWebSocket;

export { WebSocketServer as Server };

export default Object.assign(ServerWebSocket, {
    WebSocket: ServerWebSocket,
    WebSocketServer,
    Server: WebSocketServer
});
