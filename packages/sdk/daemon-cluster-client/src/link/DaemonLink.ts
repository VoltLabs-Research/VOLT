import { GatewayClient } from '@pollium/readable/gateway/client';
import { Binary } from '@pollium/readable-contracts/gateway';
import {
    TEAM_CLUSTER_DAEMON_INBOUND_MESSAGE_TYPES,
    type TeamClusterDaemonCommandAnswer,
    type TeamClusterDaemonCommandRequest,
    type TeamClusterDaemonInboundMessage,
    type TeamClusterDaemonOutboundMessage
} from '../contracts/reverseChannel';
import {
    TEAM_CLUSTER_DAEMON_LINK,
    daemonLinkProtocols,
    daemonLinkUrl,
    type TeamClusterDaemonLinkCredentials
} from './protocol';

export interface DaemonLinkOptions extends TeamClusterDaemonLinkCredentials {
    serverUrl: string;
    // Frames held while the link connects or reconnects; past it `send` drops and `request` rejects.
    queueLimit?: number;
    requestTimeoutMs?: number;
}

export interface DaemonLinkCommandReply {
    answer: TeamClusterDaemonCommandAnswer;
    body?: Uint8Array;
}

export type DaemonLinkCommandHandler = (request: TeamClusterDaemonCommandRequest) => Promise<DaemonLinkCommandReply>;

export interface DaemonLinkStreamOptions {
    // Bytes the server may not have taken yet before the sender waits.
    windowBytes?: number;
    ackTimeoutMs?: number;
}

const DEFAULT_QUEUE_LIMIT = 8192;
const DEFAULT_STREAM_WINDOW_BYTES = 1024 * 1024;
const DEFAULT_STREAM_ACK_TIMEOUT_MS = 120_000;

interface InFlightChunk {
    bytes: number;
    taken: Promise<unknown>;
}

// One plane's connection to the server's daemon channel. It is registered once the gateway says it
// accepted the socket, which it does after its connect handler bound the connection to its cluster
// and plane, and never for credentials it refused.
export class DaemonLink {
    readonly plane: TeamClusterDaemonLinkCredentials['plane'];
    readonly #client: GatewayClient;
    #registered = false;
    readonly #registeredListeners = new Set<() => void>();
    readonly #lostListeners = new Set<(reason: string) => void>();
    readonly #refusedListeners = new Set<(code: string) => void>();
    readonly #errorListeners = new Set<(code: string) => void>();
    readonly #messageListeners = new Set<(message: TeamClusterDaemonInboundMessage) => void>();

    constructor({ serverUrl, queueLimit = DEFAULT_QUEUE_LIMIT, requestTimeoutMs, ...credentials }: DaemonLinkOptions) {
        this.plane = credentials.plane;
        this.#client = new GatewayClient(daemonLinkUrl(serverUrl), {
            protocols: daemonLinkProtocols(credentials),
            queueLimit,
            ...(requestTimeoutMs === undefined ? {} : { requestTimeoutMs })
        });

        this.#client.onStatus((status) => {
            if (status === 'open') {
                this.#registered = true;
                this.#registeredListeners.forEach((listener) => listener());
                return;
            }
            if (!this.#registered) return;
            this.#registered = false;
            this.#lostListeners.forEach((listener) => listener(status));
        });
        // A link that stops on its own was refused for good (4401, or 4403 with a code); any other
        // error is the server answering a frame it could not take.
        this.#client.onError((code) => {
            const listeners = this.#client.status === 'closed' ? this.#refusedListeners : this.#errorListeners;
            listeners.forEach((listener) => listener(code));
        });

        for (const type of TEAM_CLUSTER_DAEMON_INBOUND_MESSAGE_TYPES) {
            this.#client.on(type, (data, bytes) => {
                const message = {
                    ...(data as object),
                    type,
                    ...(bytes === undefined ? {} : { chunk: bytes })
                } as TeamClusterDaemonInboundMessage;
                this.#messageListeners.forEach((listener) => listener(message));
            });
        }
    }

    get registered(): boolean {
        return this.#registered;
    }

    get bufferedAmount(): number {
        return this.#client.bufferedAmount;
    }

    onRegistered(listener: () => void): () => void {
        return subscribe(this.#registeredListeners, listener);
    }

    onLost(listener: (reason: string) => void): () => void {
        return subscribe(this.#lostListeners, listener);
    }

    onRefused(listener: (code: string) => void): () => void {
        return subscribe(this.#refusedListeners, listener);
    }

    onError(listener: (code: string) => void): () => void {
        return subscribe(this.#errorListeners, listener);
    }

    onMessage(listener: (message: TeamClusterDaemonInboundMessage) => void): () => void {
        return subscribe(this.#messageListeners, listener);
    }

    // Queued while the link reconnects; false once the queue is full or the link was closed.
    send(message: TeamClusterDaemonOutboundMessage): boolean {
        const { type, ...fields } = message;
        const { chunk, ...rest } = fields as { chunk?: Uint8Array };
        return this.#client.send(type, rest, chunk === undefined ? {} : { bytes: chunk });
    }

    // A command for the server. The payload rides under its own field, so nothing in it can be read
    // as the frame's type or id.
    request<T>(command: string, payload?: unknown, timeoutMs?: number): Promise<T> {
        return this.#client.request<T>(command, { payload }, timeoutMs === undefined ? {} : { timeoutMs });
    }

    answerCommands(handler: DaemonLinkCommandHandler): () => void {
        return this.#client.answer(TEAM_CLUSTER_DAEMON_LINK.Command, async (data) => {
            const { answer, body } = await handler(data as TeamClusterDaemonCommandRequest);
            return body === undefined ? answer : new Binary(answer, body);
        });
    }

    // Sends a stream answer's chunks. Each chunk is a request the server answers once it has taken
    // the bytes, so a slow reader on the server holds the sender to `windowBytes` in flight.
    async sendStream(
        streamId: string,
        source: AsyncIterable<Uint8Array>,
        { windowBytes = DEFAULT_STREAM_WINDOW_BYTES, ackTimeoutMs = DEFAULT_STREAM_ACK_TIMEOUT_MS }: DaemonLinkStreamOptions = {}
    ): Promise<void> {
        const inFlight: InFlightChunk[] = [];
        let pendingBytes = 0;

        try {
            for await (const chunk of source) {
                const taken = this.#client.request(TEAM_CLUSTER_DAEMON_LINK.Stream, { streamId }, { bytes: chunk, timeoutMs: ackTimeoutMs });
                // Awaited in order below; this keeps a rejection seen early from being reported as unhandled.
                taken.catch(() => undefined);
                inFlight.push({ bytes: chunk.byteLength, taken });
                pendingBytes += chunk.byteLength;

                while (pendingBytes > windowBytes) {
                    const oldest = inFlight.shift()!;
                    await oldest.taken;
                    pendingBytes -= oldest.bytes;
                }
            }
            await Promise.all(inFlight.map((chunk) => chunk.taken));
        } catch (error: unknown) {
            this.send({ type: 'stream-end', streamId, message: error instanceof Error ? error.message : String(error) });
            throw error;
        }

        this.send({ type: 'stream-end', streamId });
    }

    close(): void {
        this.#registered = false;
        this.#client.close();
    }
}

const subscribe = <T>(listeners: Set<T>, listener: T): (() => void) => {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};
