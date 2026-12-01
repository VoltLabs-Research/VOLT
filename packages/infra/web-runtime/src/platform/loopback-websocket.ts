// The browser WebSocket over the loopback network, for any realm: a backend worker's global
// WebSocket, and the page's while it hosts the stack. It has no Node imports, so the page bundles it.
import { ownBytes } from './bytes';
import { connectLoopback } from './loopback';
import type { LoopbackChannelMessage } from './loopback';

export const CONNECTING = 0;
export const OPEN = 1;
export const CLOSING = 2;
export const CLOSED = 3;

export const transferable = (data: unknown): string | ArrayBuffer => {
    if(typeof data === 'string'){
        return data;
    }
    if(data instanceof ArrayBuffer){
        return data.slice(0);
    }
    if(ArrayBuffer.isView(data)){
        return ownBytes(data).buffer;
    }
    return String(data);
};

export const postMessage = (channel: MessagePort, data: string | ArrayBuffer): void => {
    const message: LoopbackChannelMessage = { type: 'message', data };
    channel.postMessage(message, typeof data === 'string' ? [] : [data]);
};

const NativeWebSocket = globalThis.WebSocket;

interface WebSocketOptions {
    protocols?: string | string[];
    headers?: Record<string, string>;
}

// The browser WebSocket, connecting over the loopback network when the URL names a loopback host.
export class LoopbackWebSocket extends EventTarget {
    static readonly CONNECTING = CONNECTING;
    static readonly OPEN = OPEN;
    static readonly CLOSING = CLOSING;
    static readonly CLOSED = CLOSED;
    readonly CONNECTING = CONNECTING;
    readonly OPEN = OPEN;
    readonly CLOSING = CLOSING;
    readonly CLOSED = CLOSED;
    readonly url: string;
    readyState = CONNECTING;
    protocol = '';
    extensions = '';
    bufferedAmount = 0;
    binaryType: BinaryType = 'blob';
    onopen: ((event: Event) => void) | null = null;
    onmessage: ((event: MessageEvent) => void) | null = null;
    onclose: ((event: CloseEvent) => void) | null = null;
    onerror: ((event: Event) => void) | null = null;
    private readonly channel: MessagePort;

    // The second argument is the browser's protocols, or Node's `{ protocols, headers }` (undici's
    // WebSocket, which GatewayClient passes).
    constructor(url: string | URL, protocolsOrOptions?: string | string[] | WebSocketOptions){
        super();
        const target = new URL(String(url));
        this.url = target.href;
        const { protocols, headers = {} } = typeof protocolsOrOptions === 'object' && !Array.isArray(protocolsOrOptions)
            ? protocolsOrOptions
            : { protocols: protocolsOrOptions };
        const offered = Array.isArray(protocols) ? protocols : protocols ? [protocols] : [];
        this.channel = connectLoopback(Number(target.port || (target.protocol === 'https:' || target.protocol === 'wss:' ? 443 : 80)), 'ws', {
            method: 'GET',
            url: `${target.pathname}${target.search}`,
            headers: {
                ...headers,
                host: target.host,
                connection: 'Upgrade',
                upgrade: 'websocket',
                'sec-websocket-version': '13',
                ...(offered.length > 0 ? { 'sec-websocket-protocol': offered.join(', ') } : {})
            }
        });
        this.channel.onmessage = (event: MessageEvent<LoopbackChannelMessage>) => this.receive(event.data);
    }

    private dispatch<E extends Event>(event: E, handler: ((event: E) => void) | null): void {
        handler?.call(this, event);
        this.dispatchEvent(event);
    }

    private receive(message: LoopbackChannelMessage): void {
        if(message.type === 'head'){
            // The server answered the upgrade with an HTTP response instead (no route, a refusal).
            this.dispatch(new Event('error'), this.onerror);
            this.finish(1006, '', false);
        }else if(message.type === 'open'){
            this.readyState = OPEN;
            this.protocol = message.protocol;
            this.dispatch(new Event('open'), this.onopen);
        }else if(message.type === 'message'){
            const data = typeof message.data === 'string' || this.binaryType === 'arraybuffer'
                ? message.data
                : new Blob([message.data]);
            this.dispatch(new MessageEvent('message', { data }), this.onmessage);
        }else if(message.type === 'close'){
            this.finish(message.code, message.reason, true);
        }else if(message.type === 'error'){
            this.dispatch(new Event('error'), this.onerror);
            this.finish(1006, message.message, false);
        }
    }

    send(data: string | ArrayBufferLike | ArrayBufferView | Blob): void {
        if(this.readyState === CONNECTING){
            throw new DOMException("Failed to execute 'send' on 'WebSocket': Still in CONNECTING state.", 'InvalidStateError');
        }
        if(this.readyState !== OPEN){
            return;
        }
        if(data instanceof Blob){
            void data.arrayBuffer().then((buffer) => postMessage(this.channel, buffer));
            return;
        }
        postMessage(this.channel, transferable(data));
    }

    close(code = 1000, reason = ''): void {
        if(this.readyState >= CLOSING){
            return;
        }
        this.readyState = CLOSING;
        this.channel.postMessage({ type: 'close', code, reason } satisfies LoopbackChannelMessage);
        this.finish(code, reason, true);
    }

    private finish(code: number, reason: string, wasClean: boolean): void {
        if(this.readyState === CLOSED){
            return;
        }
        this.readyState = CLOSED;
        this.channel.close();
        this.dispatch(new CloseEvent('close', { code, reason, wasClean }), this.onclose);
    }
}

// The browser's WebSocket takes protocols only; the headers Node's options name cannot be sent.
const nativeProtocols = (protocolsOrOptions?: string | string[] | WebSocketOptions): string | string[] | undefined =>
    typeof protocolsOrOptions === 'object' && !Array.isArray(protocolsOrOptions) ? protocolsOrOptions.protocols : protocolsOrOptions;

// A WebSocket class that sends the URLs `route` maps to the loopback network (to the URL it
// answers) and every other one to the network.
export const routedWebSocket = (route: (url: URL) => URL | null): typeof globalThis.WebSocket => new Proxy(NativeWebSocket, {
    construct(target, args: [string | URL, (string | string[] | WebSocketOptions)?]){
        const loopback = route(new URL(String(args[0])));
        return loopback ? new LoopbackWebSocket(loopback, args[1]) : new target(args[0], nativeProtocols(args[1]));
    }
});

