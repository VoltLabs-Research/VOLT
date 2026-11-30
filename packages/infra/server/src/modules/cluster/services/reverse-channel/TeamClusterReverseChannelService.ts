import bytePlaneResolver from '@modules/cluster/services/object-gateway/BytePlaneResolver';
import type { TeamClusterReverseTunnelStream } from '@modules/cluster/services/reverse-channel/TeamClusterReverseTunnelStream';
import type { TeamClusterReverseWebSocketStream } from '@modules/cluster/services/reverse-channel/TeamClusterReverseWebSocket';
import teamClusterDaemonConnectionRegistry, {
    type DaemonConnection,
    type ReleasedDaemonConnection
} from '@modules/cluster/services/team-cluster/TeamClusterDaemonConnectionRegistry';
import TeamClusterReverseAttachedSessions from '@modules/cluster/services/reverse-channel/TeamClusterReverseAttachedSessions';
import TeamClusterReverseTunnelSessions from '@modules/cluster/services/reverse-channel/TeamClusterReverseTunnelSessions';
import ReverseChannelPendingEntries, {
    createBufferedStream,
    SESSION_ATTACH_TIMEOUT_MS
} from '@modules/cluster/services/reverse-channel/reverse-channel-pending';
import {
    bufferOf,
    type TeamClusterDaemonCommandResult,
    type TeamClusterCommandOptions,
    type TeamClusterDaemonCommandPayload,
    type TeamClusterReverseChannelStreamAttachment,
    type TeamClusterTunnelOpenOptions,
    type TeamClusterTunnelOpenRequest
} from '@modules/cluster/services/reverse-channel/reverse-channel-protocol';
import logger from '@shared/logger';
import { Binary } from '@pollium/readable-contracts/gateway';
import { randomUUID } from 'node:crypto';
import type { Writable } from 'node:stream';
import teamClusterExposureRegistryService from '@modules/cluster/services/team-cluster/TeamClusterExposureRegistryService';
import {
    REVERSE_CHANNEL,
    TEAM_CLUSTER_DAEMON_LINK,
    TEAM_CLUSTER_DAEMON_SOCKET_CHANNEL,
    type TeamClusterDaemonCommandAnswer,
    type TeamClusterDaemonCommandRequest,
    type TeamClusterDaemonOutboundMessage,
    type TeamClusterDaemonSocketChannel,
    type TeamClusterServiceExposure
} from '@voltstack/daemon-cluster-client';
import { TeamClusterErrors } from '@volt/contracts/modules/cluster/errors';
import { UpstreamError } from '@shared/errors/upstream-error';

const REQUEST_TIMEOUT_MS = 30_000;
const DAEMON_CONNECTION_WAIT_TIMEOUT_MS = 30_000;

// The frames the daemon sends that are part of a session or a stream: everything but its events.
type DaemonSessionMessage = Exclude<TeamClusterDaemonOutboundMessage, { type: 'event' }>;

const drainOf = (stream: Writable): Promise<void> => new Promise((resolve) => {
    const settle = (): void => {
        stream.off('drain', settle);
        stream.off('close', settle);
        resolve();
    };
    stream.on('drain', settle);
    stream.on('close', settle);
});

const commandResultOf = <T>(reply: unknown): TeamClusterDaemonCommandResult<T> => (
    reply instanceof Binary
        ? {
 answer: reply.data as TeamClusterDaemonCommandAnswer<T>, body: reply.bytes 
}
        : { answer: reply as TeamClusterDaemonCommandAnswer<T> }
);

class TeamClusterReverseChannelService {
    readonly #pending = new ReverseChannelPendingEntries();
    readonly #sessions = new TeamClusterReverseAttachedSessions({
        pending: this.#pending,
        requireConnection: (teamClusterId) => this.#requireConnection(teamClusterId),
        askDaemon: (connection, request) => this.#ask(connection, request, SESSION_ATTACH_TIMEOUT_MS)
    });

    readonly #tunnels = new TeamClusterReverseTunnelSessions({
        pending: this.#pending,
        requireConnection: (teamClusterId, plane) => this.#requireConnection(teamClusterId, plane)
    });

    registerDaemonConnection(connection: DaemonConnection, teamClusterId: string, plane: TeamClusterDaemonSocketChannel): void {
        const previous = teamClusterDaemonConnectionRegistry.connectionFor(teamClusterId, plane);
        if (previous && previous.id !== connection.id) {
            this.#forget(previous, new Error('Team cluster daemon connection was superseded'));
        }

        teamClusterDaemonConnectionRegistry.bind(connection, teamClusterId, plane);
    }

    unregisterDaemonConnection(connection: DaemonConnection): ReleasedDaemonConnection | null {
        const released = teamClusterDaemonConnectionRegistry.release(connection);

        if (released?.wasBound) {
            if (released.plane === TEAM_CLUSTER_DAEMON_SOCKET_CHANNEL.Control) {
                teamClusterExposureRegistryService.clearTeamCluster(released.teamClusterId);
            }
            logger.warn(`[ReverseChannel] Daemon ${released.plane} connection unregistered connectionId=${connection.id} teamClusterId=${released.teamClusterId}`);
        }

        this.#pending.rejectConnection(connection, new Error('Team cluster daemon connection was lost'));
        return released;
    }

    hasDaemonConnection(teamClusterId: string, plane: TeamClusterDaemonSocketChannel): boolean {
        return teamClusterDaemonConnectionRegistry.hasConnection(teamClusterId, plane);
    }

    async command<T = unknown>(
        teamClusterId: string,
        payload: TeamClusterDaemonCommandPayload,
        options?: TeamClusterCommandOptions
    ): Promise<TeamClusterDaemonCommandResult<T>> {
        const connection = await this.#requireConnection(teamClusterId);
        return this.#ask<T>(connection, {
            command: payload.command,
            responseType: payload.responseType,
            payload: payload.payload
        }, options?.timeoutMs ?? REQUEST_TIMEOUT_MS);
    }

    async openCommandStream(
        teamClusterId: string,
        payload: TeamClusterDaemonCommandPayload
    ): Promise<TeamClusterReverseChannelStreamAttachment> {
        const connection = await this.#requireConnection(teamClusterId);
        const streamId = randomUUID();
        const stream = createBufferedStream();
        this.#pending.set(streamId, {
 type: 'stream', connection, timeout: null, stream 
});
        this.#pending.touch(streamId);

        try {
            const { answer } = await this.#ask(connection, {
                command: payload.command,
                responseType: REVERSE_CHANNEL.ResponseType.Stream,
                payload: payload.payload,
                streamId
            }, REQUEST_TIMEOUT_MS);
            if (!answer.ok) {
                throw new UpstreamError(TeamClusterErrors.DaemonStreamRequestFailed(), answer.status);
            }

            return {
 status: answer.status, headers: answer.headers || {}, stream 
};
        } catch (error: unknown) {
            this.#pending.delete(streamId);
            stream.destroy();
            throw error;
        }
    }

    // Answered once the stream has taken the chunk, so a slow reader holds the daemon back.
    async writeStreamChunk(connection: DaemonConnection, streamId: string, chunk: Uint8Array): Promise<null> {
        const entry = this.#pending.get(streamId);
        if (entry?.type !== 'stream' || entry.connection.id !== connection.id || entry.stream.destroyed) {
            throw TeamClusterErrors.DaemonStreamRequestFailed('closed');
        }

        this.#pending.touch(streamId);
        if (!entry.stream.write(bufferOf(chunk)) || entry.drained) {
            // Every chunk written while the stream is full waits on the same drain.
            entry.drained ??= drainOf(entry.stream).finally(() => {
                entry.drained = undefined;
            });
            await entry.drained;
            if (entry.stream.destroyed) {
                throw TeamClusterErrors.DaemonStreamRequestFailed('closed');
            }
        }
        return null;
    }

    async attachWebSocket(
        teamClusterId: string,
        targetUrl: string,
        protocols?: string[]
    ): Promise<TeamClusterReverseWebSocketStream> {
        return this.#sessions.attachWebSocket(teamClusterId, targetUrl, protocols);
    }

    async openTunnel(
        teamClusterId: string,
        request: TeamClusterTunnelOpenRequest,
        options?: TeamClusterTunnelOpenOptions
    ): Promise<TeamClusterReverseTunnelStream> {
        return this.#tunnels.open(teamClusterId, request, options);
    }

    replaceExposures(teamClusterId: string, exposures: TeamClusterServiceExposure[]): void {
        teamClusterExposureRegistryService.replaceTeamClusterExposures(teamClusterId, exposures);
        bytePlaneResolver.clearTeamCluster(teamClusterId);
    }

    handleMessage(connection: DaemonConnection, message: DaemonSessionMessage): void {
        if (!teamClusterDaemonConnectionRegistry.bindingOf(connection)) {
            return;
        }

        switch (message.type) {
            case 'stream-end':
                this.#handleStreamEnd(connection, message.streamId, message.message);
                return;

            case 'session-data':
                this.#sessions.handleData(message);
                return;

            case 'session-end':
                this.#sessions.handleEnd(message);
                return;

            case 'tunnel-state':
                this.#tunnels.handleState(message);
                return;

            case 'tunnel-data':
                this.#tunnels.handleData(message);
                return;

            case 'tunnel-drain':
                this.#tunnels.handleDrain(message);
                return;

            case 'tunnel-close':
                this.#tunnels.handleClose(message);
                return;
        }
    }

    #handleStreamEnd(connection: DaemonConnection, streamId: string, message: string | undefined): void {
        const entry = this.#pending.get(streamId);
        if (entry?.type !== 'stream' || entry.connection.id !== connection.id) {
            return;
        }

        this.#pending.delete(streamId);
        if (message) {
            entry.stream.destroy(new Error(message));
            return;
        }
        entry.stream.end();
    }

    async #ask<T>(connection: DaemonConnection, request: TeamClusterDaemonCommandRequest, timeoutMs: number): Promise<TeamClusterDaemonCommandResult<T>> {
        return commandResultOf<T>(await connection.request(TEAM_CLUSTER_DAEMON_LINK.Command, request, { timeoutMs }));
    }

    #forget(connection: DaemonConnection, error: Error): void {
        teamClusterDaemonConnectionRegistry.release(connection);
        this.#pending.rejectConnection(connection, error);
    }

    #requireConnection(
        teamClusterId: string,
        plane: TeamClusterDaemonSocketChannel = TEAM_CLUSTER_DAEMON_SOCKET_CHANNEL.Control
    ): Promise<DaemonConnection> {
        return teamClusterDaemonConnectionRegistry.requireConnection(teamClusterId, plane, DAEMON_CONNECTION_WAIT_TIMEOUT_MS);
    }
}

export default new TeamClusterReverseChannelService();
