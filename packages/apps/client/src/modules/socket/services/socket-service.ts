import { channels, type SocketChannel } from '@pollium/readable-react/live/SocketChannel';
import { BROWSER_CHANNEL } from '@volt/contracts/modules/socket/gateway';
import { SocketConnectionStatus } from '@/modules/socket/utils/socket-connection-status';

type FrameListener = (data: unknown, bytes?: Uint8Array) => void;
type Answer = (data: unknown) => unknown;

// A registration kept across channels; `off` unbinds it from the current one.
interface Bound<T> {
    event: string;
    handler: T;
    off?: () => void;
}

interface HeldJoin {
    type: string;
    data: unknown;
    leave?: string;
    holders: number;
    left?: () => void;
}

// A request the server has not answered by then fails with Gateway::Timeout, as an ack did.
const REQUEST_TIMEOUT_MS = 30_000;
// How long connect() waits for the socket before it gives up; the channel itself keeps trying.
const CONNECT_TIMEOUT_MS = 20_000;

const STATUS: Record<SocketChannel['status'], SocketConnectionStatus> = {
    connecting: SocketConnectionStatus.Connecting,
    open: SocketConnectionStatus.Connected,
    reconnecting: SocketConnectionStatus.Reconnecting,
    closed: SocketConnectionStatus.Disconnected
};

const notify = <T>(listeners: Set<(value: T) => void>, value: T): void => {
    listeners.forEach((listener) => {
        try {
            listener(value);
        } catch {
        }
    });
};

const subscribe = <T>(listeners: Set<T>, listener: T): (() => void) => {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};

/**
 * The web app's one realtime link, readable-react's SocketChannel to the server's browser channel. It
 * opens on the first use, after the app booted (the browser stack installs the page's WebSocket then),
 * and is let go on sign-out and when the page goes away. What modules registered (frame listeners,
 * answers to the server's requests, joins) outlives the socket: each new channel gets all of it, and
 * the channel itself sends the joins again on every reconnect and follows the session's token.
 */
class SocketService {
    #channel: SocketChannel | null = null;
    #offs: Array<() => void> = [];
    #status = SocketConnectionStatus.Disconnected;
    readonly #frames = new Set<Bound<FrameListener>>();
    readonly #answers = new Set<Bound<Answer>>();
    #joins = new Map<string, HeldJoin>();
    readonly #connectionListeners = new Set<(connected: boolean) => void>();
    readonly #statusListeners = new Set<(status: SocketConnectionStatus) => void>();

    connect(): Promise<void> {
        const channel = this.#acquire();
        if (channel.status === 'open') return Promise.resolve();

        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                off();
                reject(new Error('Socket::Unavailable'));
            }, CONNECT_TIMEOUT_MS);
            const off = this.onConnectionStatusChange((status) => {
                if (status !== SocketConnectionStatus.Connected && status !== SocketConnectionStatus.Disconnected && status !== SocketConnectionStatus.Error) return;
                clearTimeout(timer);
                off();
                if (status === SocketConnectionStatus.Connected) resolve();
                else reject(new Error('Socket::Unavailable'));
            });
        });
    }

    disconnect(): void {
        if (!this.#channel) return;

        this.#offs.splice(0).forEach((off) => off());
        for (const bound of [...this.#frames, ...this.#answers]) bound.off = undefined;
        for (const join of this.#joins.values()) join.left = undefined;
        this.#channel = null;
        channels.release(BROWSER_CHANNEL);
        this.#setStatus(SocketConnectionStatus.Disconnected);
    }

    isConnected(): boolean {
        return this.#status === SocketConnectionStatus.Connected;
    }

    getConnectionStatus(): SocketConnectionStatus {
        return this.#status;
    }

    on<T = unknown>(event: string, listener: (data: T) => void): () => void {
        const bound: Bound<FrameListener> = { event, handler: listener as FrameListener };
        bound.off = this.#channel?.on(event, bound.handler);
        this.#frames.add(bound);

        return () => {
            this.#frames.delete(bound);
            bound.off?.();
        };
    }

    // Answers what the server asks with connection.request(); what it returns or throws is the reply.
    answer(event: string, respond: Answer): () => void {
        const bound: Bound<Answer> = { event, handler: respond };
        bound.off = this.#channel?.answer(event, respond);
        this.#answers.add(bound);

        return () => {
            this.#answers.delete(bound);
            bound.off?.();
        };
    }

    // A request: resolves with what the handler answered, rejects with its error code.
    emit<T = unknown>(event: string, data?: object): Promise<T> {
        return this.#acquire().request<T>(event, data, { timeoutMs: REQUEST_TIMEOUT_MS });
    }

    // A message: sent only while the socket is open, as nothing waits for it.
    emitWithoutAck(event: string, data?: object): boolean {
        return this.#acquire().send(event, data);
    }

    /**
     * Sent on every open until the returned function is called, which sends `leave` with the same
     * fields. A join held twice is sent once and left with its last holder.
     */
    join(type: string, data: object, leave?: string): () => void {
        const key = JSON.stringify([type, data, leave ?? null]);
        const held = this.#joins.get(key) ?? { type, data, leave, holders: 0 };
        held.holders += 1;
        this.#joins.set(key, held);

        const channel = this.#acquire();
        held.left ??= channel.join(type, data, leave);

        let released = false;
        return () => {
            if (released) return;
            released = true;
            held.holders -= 1;
            if (held.holders > 0) return;
            this.#joins.delete(key);
            held.left?.();
        };
    }

    onConnectionChange(listener: (connected: boolean) => void): () => void {
        return subscribe(this.#connectionListeners, listener);
    }

    onConnectionStatusChange(listener: (status: SocketConnectionStatus) => void): () => void {
        return subscribe(this.#statusListeners, listener);
    }

    #acquire(): SocketChannel {
        if (this.#channel) return this.#channel;

        const channel = channels.acquire(BROWSER_CHANNEL);
        this.#channel = channel;

        for (const bound of this.#frames) bound.off = channel.on(bound.event, bound.handler);
        for (const bound of this.#answers) bound.off = channel.answer(bound.event, bound.handler);
        for (const join of this.#joins.values()) join.left = channel.join(join.type, join.data, join.leave);

        this.#offs.push(channel.onStatus((status) => this.#setStatus(STATUS[status])));
        // A refusal (4401/4403 with a code) halts the channel, then reports its code; a frame's error
        // leaves it open.
        this.#offs.push(channel.onError(() => {
            if (channel.status === 'closed') this.#setStatus(SocketConnectionStatus.Error);
        }));

        return channel;
    }

    #setStatus(status: SocketConnectionStatus): void {
        if (status === this.#status) return;

        const wasConnected = this.#status === SocketConnectionStatus.Connected;
        this.#status = status;
        notify(this.#statusListeners, status);

        const connected = status === SocketConnectionStatus.Connected;
        if (connected !== wasConnected) notify(this.#connectionListeners, connected);
    }
}

const socketService = new SocketService();

export type { SocketService };

export default socketService;
