import type { TeamClusterDaemonServerEventMessage } from '@shared/contracts/channel/server-event';
import type { ExposureSnapshotMessage } from '@shared/contracts/types/container-types';

export interface BufferedDaemonEventOptions {
    dedupeKey?: string;
}

export type ImmediateTransportMessage = ExposureSnapshotMessage | TeamClusterDaemonServerEventMessage;

export interface ClusterDaemonEventPublisher {
    emitBufferedMessage(
        message: TeamClusterDaemonServerEventMessage,
        options?: BufferedDaemonEventOptions
    ): void;

    emitMessage(message: ImmediateTransportMessage): void;
}
