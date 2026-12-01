import type { TeamClusterDaemonSocketHeaders } from '../contracts/reverseChannel';

// `error` is the code of a refusal, answered with `status` (500 when unset).
export interface CommandResult<T = unknown> {
    status?: number;
    data?: T;
    error?: string;
    body?: Uint8Array;
    headers?: TeamClusterDaemonSocketHeaders;
    stream?: ReadableStream<Uint8Array>;
};

export interface HandlerContext {
    command: string;
};
