import type { RuntimeProgressEvent } from './events';
import type { TeamClusterServiceExposure, TeamClusterServiceExposureAccessMode } from './exposure';

type ValueOf<T> = T[keyof T];

export const REVERSE_CHANNEL = Object.freeze({
    ResponseType: Object.freeze({
        Json: 'json',
        Buffer: 'buffer',
        Stream: 'stream'
    }),
    SessionKind: Object.freeze({
        Terminal: 'terminal',
        Tunnel: 'tunnel',
        WebSocket: 'websocket'
    }),
    TerminalTarget: Object.freeze({
        Container: 'container',
        Host: 'host'
    }),
    TunnelSessionStatus: Object.freeze({
        Opening: 'opening',
        Open: 'open',
        Closed: 'closed'
    })
});

export type TeamClusterDaemonResponseType = ValueOf<typeof REVERSE_CHANNEL.ResponseType>;
export type TeamClusterDaemonSessionKind = ValueOf<typeof REVERSE_CHANNEL.SessionKind>;
export type TeamClusterDaemonTerminalTarget = ValueOf<typeof REVERSE_CHANNEL.TerminalTarget>;
export type TeamClusterTunnelSessionStatus = ValueOf<typeof REVERSE_CHANNEL.TunnelSessionStatus>;

export const TEAM_CLUSTER_DAEMON_SOCKET_CHANNEL = Object.freeze({
    Heartbeat: 'heartbeat',
    Control: 'control',
    ObjectGateway: 'object-gateway',
    Events: 'events'
});

export type TeamClusterDaemonSocketChannel = ValueOf<typeof TEAM_CLUSTER_DAEMON_SOCKET_CHANNEL>;

export interface TeamClusterDaemonSocketHeaders {
    [key: string]: string;
};

// What the server asks a daemon with a `command` request. A stream answer's frames carry the
// `streamId` the server chose, so the server routes them before the answer itself has arrived.
export interface TeamClusterDaemonCommandRequest {
    command: string;
    responseType?: TeamClusterDaemonResponseType;
    payload?: unknown;
    streamId?: string;
};

export interface TeamClusterDaemonSuccessEnvelope<T> {
    status: 'success';
    data: T;
};

export interface TeamClusterDaemonErrorResult {
    status: 'error';
    code: string;
    message: string;
};

// A daemon's answer to a `command` request. A buffer answer carries its body as the frame's bytes.
export interface TeamClusterDaemonCommandAnswer<T = unknown> {
    ok: boolean;
    status: number;
    data?: TeamClusterDaemonSuccessEnvelope<T | TeamClusterDaemonErrorResult>;
    headers?: TeamClusterDaemonSocketHeaders;
    message?: string;
};

export interface TeamClusterDaemonSocketStreamPayload {
    type: 'stream';
    streamId: string;
    chunk: Uint8Array;
};

export interface TeamClusterDaemonSocketStreamStatePayload {
    type: 'stream-end';
    streamId: string;
    message?: string;
};

export interface TeamClusterDaemonSessionAttachPayload {
    sessionId: string;
    kind: TeamClusterDaemonSessionKind;
    terminalTarget?: TeamClusterDaemonTerminalTarget;
    containerId?: string;
    targetUrl?: string;
    protocols?: string[];
};

export interface TeamClusterDaemonSessionAttachResult {
    attached: boolean;
    selectedProtocol?: string;
};

export interface TeamClusterDaemonSessionInputPayload {
    type: 'session-input';
    sessionId: string;
    chunk: Uint8Array;
    isBinary: boolean;
};

export interface TeamClusterDaemonSessionDetachPayload {
    type: 'session-detach';
    sessionId: string;
};

export interface TeamClusterDaemonSessionDataPayload {
    type: 'session-data';
    sessionId: string;
    chunk: Uint8Array;
    isBinary: boolean;
};

export interface TeamClusterDaemonSessionEndPayload {
    type: 'session-end';
    sessionId: string;
    code?: number;
    message?: string;
    error?: string;
};

export interface TeamClusterDaemonExposureSnapshotPayload {
    type: 'exposure-snapshot';
    exposures: TeamClusterServiceExposure[];
};

export interface TeamClusterDaemonExposureTunnelOpenPayload {
    type: 'tunnel-open';
    sessionId: string;
    exposureId: string;
    accessMode: TeamClusterServiceExposureAccessMode;
};

export interface TeamClusterDaemonDirectTunnelOpenPayload {
    type: 'tunnel-open';
    sessionId: string;
    targetHost: string;
    targetPort: number;
    accessMode: TeamClusterServiceExposureAccessMode;
};

export type TeamClusterDaemonTunnelOpenPayload =
    | TeamClusterDaemonExposureTunnelOpenPayload
    | TeamClusterDaemonDirectTunnelOpenPayload;

export interface TeamClusterDaemonTunnelStatePayload {
    type: 'tunnel-state';
    sessionId: string;
    status: TeamClusterTunnelSessionStatus;
    message?: string;
    error?: string;
};

export interface TeamClusterDaemonTunnelDataPayload {
    type: 'tunnel-data';
    sessionId: string;
    chunk: Uint8Array;
    isBinary: boolean;
    sequence?: number;
    requiresAck?: boolean;
};

export interface TeamClusterDaemonTunnelDrainPayload {
    type: 'tunnel-drain';
    sessionId: string;
    sequence: number;
};

export interface TeamClusterDaemonTunnelClosePayload {
    type: 'tunnel-close';
    sessionId: string;
    code?: number;
    message?: string;
};

export interface TeamClusterDaemonContainerCreateProgress {
    operationId: string;
    step?: string;
    image?: string;
    containerName?: string;
    containerId?: string;
};

export type TeamClusterDaemonRuntimeProgressPayload = RuntimeProgressEvent & { type: 'runtime-progress' };

// Everything a daemon reports that is not an answer (job events, heartbeats, exposure snapshots,
// log chunks) travels as one `event` frame; the server reads `event.type`.
export interface TeamClusterDaemonEventPayload<TEvent extends { type: string } = { type: string; [field: string]: unknown }> {
    type: 'event';
    event: TEvent;
};

// The frames of the daemon channel that are not requests, by who sends them. `chunk`, where a frame
// has one, is the binary frame's bytes on the wire.
export type TeamClusterDaemonInboundMessage =
    | TeamClusterDaemonSessionInputPayload
    | TeamClusterDaemonSessionDetachPayload
    | TeamClusterDaemonTunnelOpenPayload
    | TeamClusterDaemonTunnelDataPayload
    | TeamClusterDaemonTunnelDrainPayload
    | TeamClusterDaemonTunnelClosePayload;

export type TeamClusterDaemonOutboundMessage =
    | TeamClusterDaemonEventPayload
    | TeamClusterDaemonSocketStreamStatePayload
    | TeamClusterDaemonSessionDataPayload
    | TeamClusterDaemonSessionEndPayload
    | TeamClusterDaemonTunnelStatePayload
    | TeamClusterDaemonTunnelDataPayload
    | TeamClusterDaemonTunnelDrainPayload
    | TeamClusterDaemonTunnelClosePayload;

export const TEAM_CLUSTER_DAEMON_INBOUND_MESSAGE_TYPES = Object.freeze([
    'session-input',
    'session-detach',
    'tunnel-open',
    'tunnel-data',
    'tunnel-drain',
    'tunnel-close'
] as const satisfies ReadonlyArray<TeamClusterDaemonInboundMessage['type']>);
