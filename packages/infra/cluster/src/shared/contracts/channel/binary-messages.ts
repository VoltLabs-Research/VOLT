import type {
    TeamClusterDaemonInboundMessage,
    TeamClusterDaemonOutboundMessage,
    TeamClusterDaemonSessionInputPayload,
    TeamClusterDaemonTunnelDataPayload,
    TeamClusterDaemonTunnelDrainPayload,
    TeamClusterDaemonDirectTunnelOpenPayload,
    BinaryChunk
} from '@voltstack/daemon-cluster-client';

type WithInboundChunk<T extends { chunk: Uint8Array }> = Omit<T, 'chunk'> & { chunk: BinaryChunk };

export type BinarySessionInputPayload = WithInboundChunk<TeamClusterDaemonSessionInputPayload>;
export type BinaryTunnelDataPayload = WithInboundChunk<TeamClusterDaemonTunnelDataPayload>;
export type BinaryTunnelDrainPayload = TeamClusterDaemonTunnelDrainPayload;

export type DirectTunnelOpenPayload = TeamClusterDaemonDirectTunnelOpenPayload;

type WidenInboundChunks<T> = T extends { chunk: Uint8Array } ? WithInboundChunk<T> : T;

export type ReverseChannelInboundMessage = WidenInboundChunks<TeamClusterDaemonInboundMessage>;

export type ReverseChannelOutboundMessage = TeamClusterDaemonOutboundMessage;
