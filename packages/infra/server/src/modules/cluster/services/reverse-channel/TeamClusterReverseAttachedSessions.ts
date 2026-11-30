import {
    bufferOf,
    sendToDaemon,
    type TeamClusterDaemonCommandResult
} from '@modules/cluster/services/reverse-channel/reverse-channel-protocol';
import {
    REVERSE_CHANNEL,
    type TeamClusterDaemonCommandRequest,
    type TeamClusterDaemonSessionAttachPayload,
    type TeamClusterDaemonSessionAttachResult,
    type TeamClusterDaemonSessionDataPayload,
    type TeamClusterDaemonSessionEndPayload
} from '@voltstack/daemon-cluster-client';
import type { PendingWebSocketEntry } from '@modules/cluster/services/reverse-channel/reverse-channel-pending';
import type ReverseChannelPendingEntries from '@modules/cluster/services/reverse-channel/reverse-channel-pending';
import { TeamClusterReverseWebSocketStream } from '@modules/cluster/services/reverse-channel/TeamClusterReverseWebSocket';
import type { DaemonConnection } from '@modules/cluster/services/team-cluster/TeamClusterDaemonConnectionRegistry';
import { randomUUID } from 'node:crypto';
import { UpstreamError } from '@shared/errors/upstream-error';
import { TeamClusterErrors } from '@volt/contracts/modules/cluster/errors';

interface TeamClusterReverseAttachedSessionsOptions {
    pending: ReverseChannelPendingEntries;
    requireConnection: (teamClusterId: string) => Promise<DaemonConnection>;
    askDaemon: (connection: DaemonConnection, request: TeamClusterDaemonCommandRequest) => Promise<TeamClusterDaemonCommandResult>;
}

const SESSION_ATTACH_COMMAND = 'session.attach';

export default class TeamClusterReverseAttachedSessions {
    readonly #pending: ReverseChannelPendingEntries;
    readonly #requireConnection: TeamClusterReverseAttachedSessionsOptions['requireConnection'];
    readonly #askDaemon: TeamClusterReverseAttachedSessionsOptions['askDaemon'];

    constructor(options: TeamClusterReverseAttachedSessionsOptions) {
        this.#pending = options.pending;
        this.#requireConnection = options.requireConnection;
        this.#askDaemon = options.askDaemon;
    }

    async attachWebSocket(
        teamClusterId: string,
        targetUrl: string,
        protocols?: string[]
    ): Promise<TeamClusterReverseWebSocketStream> {
        const connection = await this.#requireConnection(teamClusterId);
        const sessionId = randomUUID();
        const stream = new TeamClusterReverseWebSocketStream((message) => {
            sendToDaemon(connection, {
                type: 'session-input',
                sessionId,
                chunk: message.data,
                isBinary: message.isBinary
            });
        }, () => {
            this.detach(sessionId);
        });

        // Held before the daemon is asked: its first data may arrive before its answer.
        this.#pending.set(sessionId, {
 type: 'websocket', connection, timeout: null, stream 
});

        const attach: TeamClusterDaemonSessionAttachPayload = {
            sessionId,
            kind: REVERSE_CHANNEL.SessionKind.WebSocket,
            targetUrl,
            ...(protocols?.length ? { protocols } : {})
        };

        try {
            const { answer } = await this.#askDaemon(connection, {
                command: SESSION_ATTACH_COMMAND,
                responseType: REVERSE_CHANNEL.ResponseType.Json,
                payload: attach
            });
            if (!answer.ok) {
                throw new UpstreamError(TeamClusterErrors.DaemonRequestFailed(answer.error), answer.status);
            }

            const attachResult = answer.data as TeamClusterDaemonSessionAttachResult | undefined;
            stream.protocol = attachResult?.selectedProtocol;
            this.#pending.touch(sessionId);
            return stream;
        } catch (error: unknown) {
            this.#pending.delete(sessionId);
            stream.destroy();
            throw error;
        }
    }

    handleData(payload: TeamClusterDaemonSessionDataPayload): void {
        const entry = this.#entryFor(payload.sessionId);
        if (!entry) {
            return;
        }

        this.#pending.touch(payload.sessionId);
        entry.stream.emitData({
            data: bufferOf(payload.chunk),
            isBinary: payload.isBinary
        });
    }

    handleEnd(payload: TeamClusterDaemonSessionEndPayload): void {
        const entry = this.#entryFor(payload.sessionId);
        if (!entry) {
            return;
        }

        if (payload.error) {
            entry.stream.emitError(new Error(payload.error));
        } else {
            entry.stream.emitEnd({
                code: payload.code,
                message: payload.message
            });
        }

        this.#pending.delete(payload.sessionId);
    }

    detach(sessionId: string): void {
        const entry = this.#entryFor(sessionId);
        if (!entry) {
            return;
        }

        sendToDaemon(entry.connection, {
            type: 'session-detach',
            sessionId
        });
        this.#pending.delete(sessionId);
    }

    #entryFor(sessionId: string): PendingWebSocketEntry | null {
        const entry = this.#pending.get(sessionId);
        return entry?.type === 'websocket' ? entry : null;
    }
}
