import type {
    TeamClusterDaemonCommandAnswer,
    TeamClusterDaemonInboundMessage,
    TeamClusterDaemonOutboundMessage,
    TeamClusterDaemonResponseType
} from '@voltstack/daemon-cluster-client';

// What the daemon process and its control-plane child say to each other over IPC (advanced
// serialization, so bytes cross as Uint8Array).

export type ControlPlaneParentMessage =
    | { type: 'emit'; message: TeamClusterDaemonOutboundMessage }
    | { type: 'send-command'; ipcRequestId: string; command: string; payload?: object; timeoutMs?: number }
    | { type: 'command-response'; ipcRequestId: string; answer: TeamClusterDaemonCommandAnswer; body?: Uint8Array; streamId?: string }
    | { type: 'stream-chunk'; streamId: string; chunk: Uint8Array }
    | { type: 'stream-end'; streamId: string; error?: string };

export type ControlPlaneChildMessage =
    | { type: 'connected' }
    | { type: 'disconnected'; reason: string }
    | { type: 'refused'; message: string }
    | { type: 'error'; message: string }
    | { type: 'inbound-message'; message: TeamClusterDaemonInboundMessage }
    | {
        type: 'inbound-command';
        ipcRequestId: string;
        command: string;
        responseType?: TeamClusterDaemonResponseType;
        payload?: unknown;
        streamId?: string;
    }
    | { type: 'send-command-result'; ipcRequestId: string; ok: boolean; data?: unknown; message?: string }
    | { type: 'stream-pull'; streamId: string }
    | { type: 'stream-cancel'; streamId: string; message: string };
