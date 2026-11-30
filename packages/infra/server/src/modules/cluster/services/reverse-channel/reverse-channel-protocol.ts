import { OBJECT_GATEWAY_EXPOSURE_ID } from '@modules/cluster/services/object-gateway/object-gateway-paths';
import {
    type TeamClusterServiceExposureAccessMode,
    TEAM_CLUSTER_DAEMON_SOCKET_CHANNEL,
    type TeamClusterDaemonResponseType,
    type TeamClusterDaemonSocketChannel,
    type TeamClusterDaemonSocketHeaders,
    type TeamClusterDaemonTunnelOpenPayload
} from '@voltstack/daemon-cluster-client';
import type { DaemonConnection } from '@modules/cluster/services/team-cluster/TeamClusterDaemonConnectionRegistry';
import type {
    TeamClusterDaemonCommandAnswer,
    TeamClusterDaemonInboundMessage
} from '@voltstack/daemon-cluster-client';
import type { PassThrough } from 'node:stream';

export interface TeamClusterDaemonCommandPayload {
    command: string;
    payload?: unknown;
    responseType: TeamClusterDaemonResponseType;
}

export interface TeamClusterCommandOptions {
    timeoutMs?: number;
}

export interface TeamClusterExposureTunnelOpenRequest {
    exposureId: string;
    accessMode: TeamClusterServiceExposureAccessMode;
}

export interface TeamClusterDirectTunnelOpenRequest {
    targetHost: string;
    targetPort: number;
    accessMode: TeamClusterServiceExposureAccessMode;
}

export type TeamClusterTunnelOpenRequest = TeamClusterExposureTunnelOpenRequest | TeamClusterDirectTunnelOpenRequest;

export interface TeamClusterTunnelOpenOptions {
    timeoutMs?: number;
    timeoutMessage?: string;
}

export interface TeamClusterReverseChannelStreamAttachment {
    status: number;
    headers: TeamClusterDaemonSocketHeaders;
    stream: PassThrough;
}

export interface TeamClusterDaemonCommandResult<T = unknown> {
    answer: TeamClusterDaemonCommandAnswer<T>;
    body?: Uint8Array;
}

// A message's `chunk` goes as the binary frame's bytes, its other fields as the frame's data.
export const sendToDaemon = (connection: DaemonConnection, message: TeamClusterDaemonInboundMessage): boolean => {
    const { type, ...fields } = message;
    const { chunk, ...data } = fields as { chunk?: Uint8Array };
    return connection.send(type, data, chunk);
};

// A binary frame's bytes as a Buffer over the same memory.
export const bufferOf = (bytes: Uint8Array): Buffer => Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);

export const resolveTunnelChannel = (
    request: TeamClusterTunnelOpenRequest
): TeamClusterDaemonSocketChannel => {
    return 'exposureId' in request && request.exposureId === OBJECT_GATEWAY_EXPOSURE_ID
        ? TEAM_CLUSTER_DAEMON_SOCKET_CHANNEL.ObjectGateway
        : TEAM_CLUSTER_DAEMON_SOCKET_CHANNEL.Control;
};

export const createTunnelOpenPayload = (
    sessionId: string,
    request: TeamClusterTunnelOpenRequest
): TeamClusterDaemonTunnelOpenPayload => ({
    type: 'tunnel-open',
    sessionId,
    ...request
});

export const clearPendingTimeout = (timeout: NodeJS.Timeout | null): void => {
    if (timeout) {
        clearTimeout(timeout);
    }
};
