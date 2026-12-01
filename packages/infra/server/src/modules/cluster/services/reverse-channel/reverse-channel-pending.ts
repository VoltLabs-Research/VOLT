import { clearPendingTimeout } from '@modules/cluster/services/reverse-channel/reverse-channel-protocol';
import type { DaemonConnection } from '@modules/cluster/services/team-cluster/TeamClusterDaemonConnectionRegistry';
import type { TeamClusterReverseTunnelStream } from '@modules/cluster/services/reverse-channel/TeamClusterReverseTunnelStream';
import type { TeamClusterReverseWebSocketStream } from '@modules/cluster/services/reverse-channel/TeamClusterReverseWebSocket';
import logger from '@shared/logger';
import { readPositiveIntegerEnv } from '@shared/utilities/env';
import { PassThrough } from 'node:stream';

export const TUNNEL_FLOW_CONTROL_WINDOW_BYTES = readPositiveIntegerEnv(
    'TEAM_CLUSTER_REVERSE_TUNNEL_WINDOW_BYTES',
    8 * 1024 * 1024
);
export const TUNNEL_FLOW_CONTROL_LOW_WATER_BYTES = Math.max(
    64 * 1024,
    Math.floor(TUNNEL_FLOW_CONTROL_WINDOW_BYTES / 2)
);
export const TUNNEL_DRAIN_TIMEOUT_MS = readPositiveIntegerEnv(
    'TEAM_CLUSTER_REVERSE_TUNNEL_DRAIN_TIMEOUT_MS',
    120_000
);
export const SESSION_ATTACH_TIMEOUT_MS = 15_000;

const STREAM_HIGH_WATER_MARK = 256 * 1024;
const SESSION_IDLE_TTL_MS = 10 * 60 * 1000;
const SESSION_SWEEP_INTERVAL_MS = 60 * 1000;

interface BasePendingEntry {
    connection: DaemonConnection;
    timeout: NodeJS.Timeout | null;
}

// A stream answer, held from the moment its command is sent: its chunks may arrive before the answer.
export interface PendingStreamEntry extends BasePendingEntry {
    type: 'stream';
    stream: PassThrough;
    drained?: Promise<void>;
}

export interface PendingWebSocketEntry extends BasePendingEntry {
    type: 'websocket';
    stream: TeamClusterReverseWebSocketStream;
}

interface PendingTunnelWriteAck {
    bytes: number;
    timeout: NodeJS.Timeout;
}

export interface PendingTunnelEntry extends BasePendingEntry {
    type: 'tunnel';
    stream: TeamClusterReverseTunnelStream;
    resolve: (stream: TeamClusterReverseTunnelStream) => void;
    reject: (error: Error) => void;
    nextWriteSequence: number;
    pendingWriteAcks: Map<number, PendingTunnelWriteAck>;
    pendingWriteBytes: number;
    blockedWriteCallback?: (error?: Error | null) => void;
}

export type PendingEntry =
    | PendingStreamEntry
    | PendingWebSocketEntry
    | PendingTunnelEntry;

interface PendingPromiseOptions<TResult, TEntry extends PendingTunnelEntry> {
    correlationId: string;
    timeoutMs: number;
    timeoutMessage: string;
    createEntry: (
        resolve: (value: TResult) => void,
        reject: (error: Error) => void,
        timeout: NodeJS.Timeout | null
    ) => TEntry;
    emitMessage: () => void;
}

export const createBufferedStream = (): PassThrough => new PassThrough({ highWaterMark: STREAM_HIGH_WATER_MARK });

export const failPendingTunnelWrites = (entry: PendingTunnelEntry, error: Error): void => {
    for (const pendingAck of entry.pendingWriteAcks.values()) {
        clearTimeout(pendingAck.timeout);
    }

    entry.pendingWriteAcks.clear();
    entry.pendingWriteBytes = 0;

    if (!entry.blockedWriteCallback) {
        return;
    }

    const callback = entry.blockedWriteCallback;
    entry.blockedWriteCallback = undefined;
    callback(error);
};

export default class ReverseChannelPendingEntries {
    #entries = new Map<string, PendingEntry>();
    #lastActivityAt = new Map<string, number>();

    constructor() {
        const sweepTimer = setInterval(() => {
            this.#sweepIdleSessions();
        }, SESSION_SWEEP_INTERVAL_MS);
        sweepTimer.unref();
    }

    get(correlationId: string): PendingEntry | undefined {
        return this.#entries.get(correlationId);
    }

    delete(correlationId: string): void {
        this.#entries.delete(correlationId);
        this.#lastActivityAt.delete(correlationId);
    }

    touch(correlationId: string): void {
        this.#lastActivityAt.set(correlationId, Date.now());
    }

    set(correlationId: string, entry: PendingEntry): void {
        this.#entries.set(correlationId, entry);
    }

    // A tunnel waits for the daemon's `tunnel-state` answer, bounded by its own timeout.
    create<TResult, TEntry extends PendingTunnelEntry>(options: PendingPromiseOptions<TResult, TEntry>): Promise<TResult> {
        return new Promise((resolve, reject) => {
            const timeout = options.timeoutMs <= 0
                ? null
                : setTimeout(() => {
                    const entry = this.#entries.get(options.correlationId);
                    if (entry?.type === 'tunnel') {
                        this.reject(options.correlationId, entry, new Error(options.timeoutMessage));
                    }
                }, options.timeoutMs);

            this.#entries.set(options.correlationId, options.createEntry(resolve, reject, timeout));
            options.emitMessage();
        });
    }

    rejectConnection(connection: DaemonConnection, error: Error): void {
        for (const [correlationId, entry] of this.#entries) {
            if (entry.connection.id === connection.id) {
                this.reject(correlationId, entry, error);
            }
        }
    }

    reject(correlationId: string, entry: PendingEntry, error: Error): void {
        this.delete(correlationId);
        clearPendingTimeout(entry.timeout);

        switch (entry.type) {
            case 'websocket':
                entry.stream.emitError(error);
                entry.stream.destroy();
                return;

            case 'tunnel':
                if (entry.timeout) {
                    entry.reject(error);
                    return;
                }
                failPendingTunnelWrites(entry, error);
                entry.stream.fail(error);
                return;

            case 'stream':
                entry.stream.destroy(error);
                return;
        }
    }

    #sweepIdleSessions(): void {
        const now = Date.now();

        for (const [correlationId, lastActiveAt] of this.#lastActivityAt) {
            if (now - lastActiveAt <= SESSION_IDLE_TTL_MS) {
                continue;
            }

            const entry = this.#entries.get(correlationId);
            if (!entry) {
                this.#lastActivityAt.delete(correlationId);
                continue;
            }

            logger.warn(`[ReverseChannel] Session idle TTL expired — cleaning up sessionId=${correlationId} type=${entry.type}`);

            if (entry.type === 'tunnel') {
                failPendingTunnelWrites(entry, new Error('Tunnel session idle TTL expired'));
                entry.stream.closeRemote();
            } else {
                entry.stream.destroy();
            }

            this.delete(correlationId);
        }
    }
}
