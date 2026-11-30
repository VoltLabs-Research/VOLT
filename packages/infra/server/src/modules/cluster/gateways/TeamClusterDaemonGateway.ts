import BaseGateway, {
    Bytes,
    Channel,
    Connection,
    OnConnect,
    OnDisconnect,
    OnMessage,
    OnShutdown,
    Payload
} from '@pollium/readable/gateway/Gateway';
import { Middleware } from '@pollium/readable/http/middleware';
import TeamClusterEntity from '@modules/cluster/models/TeamCluster';
import { toTeamClusterLike } from '@modules/cluster/contracts/team-cluster';
import clusterDaemonLifecycleService from '@modules/cluster/services/daemon/ClusterDaemonLifecycleService';
import { daemonBindingOf, DaemonLinkRoute } from '@modules/cluster/services/daemon/DaemonLinkGuard';
import teamClusterDaemonEventRouter, { type TeamClusterDaemonEvent } from '@modules/cluster/services/daemon/TeamClusterDaemonEventRouter';
import teamClusterReverseChannelService from '@modules/cluster/services/reverse-channel/TeamClusterReverseChannelService';
import teamClusterDaemonConnectionRegistry, {
    type DaemonBinding,
    type DaemonConnection
} from '@modules/cluster/services/team-cluster/TeamClusterDaemonConnectionRegistry';
import teamClusterHeartbeatMonitor from '@modules/cluster/services/team-cluster/TeamClusterHeartbeatMonitor';
import teamClusterLifecycleService from '@modules/cluster/services/team-cluster/TeamClusterLifecycleService';
import logger from '@shared/logger';
import { readPositiveIntegerEnv } from '@shared/utilities/env';
import {
    TEAM_CLUSTER_DAEMON_CHANNEL_PATH,
    TEAM_CLUSTER_DAEMON_LINK,
    TEAM_CLUSTER_DAEMON_SOCKET_CHANNEL,
    type TeamClusterDaemonLifecycleCommand,
    type TeamClusterDaemonOutboundMessage,
    type TeamClusterDaemonRegisteredFrame,
    type TeamClusterDaemonSocketChannel
} from '@voltstack/daemon-cluster-client';
import { DaemonCommand } from '@volt/contracts/modules/cluster/daemon-commands';
import { ClusterDaemonErrors, TeamClusterErrors } from '@volt/contracts/modules/cluster/errors';

interface CommandFrame<TPayload> {
    payload?: TPayload;
}

interface StreamChunkFrame {
    streamId: string;
}

type SessionFrame = Exclude<TeamClusterDaemonOutboundMessage, { type: 'event' }>;

const DISCONNECT_GRACE_MS = readPositiveIntegerEnv('TEAM_CLUSTER_DAEMON_DISCONNECT_GRACE_MS', 60_000);

// A buffer answer carries a whole object body in one frame, so the limit matches what the
// socket.io link allowed.
const MAX_DAEMON_FRAME_BYTES = 512 * 1024 * 1024;
const PING_INTERVAL_MS = 10_000;

// Losing either of these planes is what marks a cluster disconnected.
const LIFECYCLE_PLANES: ReadonlySet<TeamClusterDaemonSocketChannel> = new Set([
    TEAM_CLUSTER_DAEMON_SOCKET_CHANNEL.Control,
    TEAM_CLUSTER_DAEMON_SOCKET_CHANNEL.Heartbeat
]);

// The cluster daemon's link: one connection per (cluster, plane), signed in at the upgrade by the
// daemon's own credentials, never by a user session.
@Channel(TEAM_CLUSTER_DAEMON_CHANNEL_PATH, {
    maxPayload: MAX_DAEMON_FRAME_BYTES,
    pingIntervalMs: PING_INTERVAL_MS,
    // The planes carry tunnelled bytes and already-compressed objects: deflate would only cost CPU.
    compression: false,
    refusal: 'close'
})
@Middleware(DaemonLinkRoute)
export default class TeamClusterDaemonGateway extends BaseGateway {
    readonly #disconnectTimers = new Map<string, ReturnType<typeof setTimeout>>();

    constructor() {
        super();
        teamClusterHeartbeatMonitor.start();
    }

    @OnConnect()
    async connected(@Connection() connection: DaemonConnection): Promise<void> {
        const binding = daemonBindingOf(connection.req);
        Object.assign(connection.data, binding);

        if (LIFECYCLE_PLANES.has(binding.plane)) {
            this.#clearDisconnect(binding.teamClusterId);
            await teamClusterLifecycleService.markDaemonConnected(binding.teamClusterId);
        }

        teamClusterReverseChannelService.registerDaemonConnection(connection, binding.teamClusterId, binding.plane);
        connection.send(TEAM_CLUSTER_DAEMON_LINK.Registered, binding satisfies TeamClusterDaemonRegisteredFrame);
    }

    @OnDisconnect()
    disconnected(@Connection() connection: DaemonConnection): void {
        const released = teamClusterReverseChannelService.unregisterDaemonConnection(connection);
        if (released && LIFECYCLE_PLANES.has(released.plane)) {
            this.#scheduleDisconnect(released.teamClusterId, released.plane);
        }
    }

    @OnShutdown()
    shutdown(): void {
        for (const timer of this.#disconnectTimers.values()) {
            clearTimeout(timer);
        }
        this.#disconnectTimers.clear();
        teamClusterHeartbeatMonitor.stop();
    }

    @OnMessage(DaemonCommand.RuntimeConfigGet)
    async runtimeConfig(@Connection() connection: DaemonConnection) {
        const { teamClusterId } = this.#bindingOf(connection);
        const entity = await TeamClusterEntity.findOneBy({ id: teamClusterId });
        if (!entity) {
            throw TeamClusterErrors.NotFound();
        }

        const teamCluster = toTeamClusterLike(entity);
        return {
            queueConcurrency: teamCluster.props.queueConcurrency,
            queueScopeLimits: teamCluster.props.queueScopeLimits,
            roleConfig: teamCluster.props.roleConfig,
            effectiveCapabilities: teamCluster.effectiveCapabilities
        };
    }

    @OnMessage(DaemonCommand.RuntimeLifecycle)
    async runtimeLifecycle(
        @Connection() connection: DaemonConnection,
        @Payload() frame: CommandFrame<TeamClusterDaemonLifecycleCommand>
    ) {
        const { teamClusterId } = this.#bindingOf(connection);
        if (frame.payload?.teamClusterId !== teamClusterId) {
            throw ClusterDaemonErrors.Unauthorized();
        }

        return clusterDaemonLifecycleService.updateLifecycle(frame.payload);
    }

    @OnMessage(TEAM_CLUSTER_DAEMON_LINK.Stream)
    streamChunk(
        @Connection() connection: DaemonConnection,
        @Payload() frame: StreamChunkFrame,
        @Bytes() bytes: Uint8Array | undefined
    ) {
        return teamClusterReverseChannelService.writeStreamChunk(connection, frame.streamId, bytes ?? new Uint8Array());
    }

    @OnMessage('event')
    async event(@Connection() connection: DaemonConnection, @Payload() frame: { event: TeamClusterDaemonEvent }): Promise<void> {
        const binding = teamClusterDaemonConnectionRegistry.bindingOf(connection);
        if (!binding) {
            return;
        }

        await teamClusterDaemonEventRouter.route(binding, frame.event, (teamClusterId) => this.#clearDisconnect(teamClusterId));
    }

    @OnMessage('stream-end')
    streamEnd(@Connection() connection: DaemonConnection, @Payload() frame: SessionFrame): void {
        teamClusterReverseChannelService.handleMessage(connection, frame);
    }

    @OnMessage('session-data')
    sessionData(@Connection() connection: DaemonConnection, @Payload() frame: SessionFrame, @Bytes() bytes: Uint8Array | undefined): void {
        teamClusterReverseChannelService.handleMessage(connection, {
 ...frame, chunk: bytes ?? new Uint8Array() 
} as SessionFrame);
    }

    @OnMessage('session-end')
    sessionEnd(@Connection() connection: DaemonConnection, @Payload() frame: SessionFrame): void {
        teamClusterReverseChannelService.handleMessage(connection, frame);
    }

    @OnMessage('tunnel-state')
    tunnelState(@Connection() connection: DaemonConnection, @Payload() frame: SessionFrame): void {
        teamClusterReverseChannelService.handleMessage(connection, frame);
    }

    @OnMessage('tunnel-data')
    tunnelData(@Connection() connection: DaemonConnection, @Payload() frame: SessionFrame, @Bytes() bytes: Uint8Array | undefined): void {
        teamClusterReverseChannelService.handleMessage(connection, {
 ...frame, chunk: bytes ?? new Uint8Array() 
} as SessionFrame);
    }

    @OnMessage('tunnel-drain')
    tunnelDrain(@Connection() connection: DaemonConnection, @Payload() frame: SessionFrame): void {
        teamClusterReverseChannelService.handleMessage(connection, frame);
    }

    @OnMessage('tunnel-close')
    tunnelClose(@Connection() connection: DaemonConnection, @Payload() frame: SessionFrame): void {
        teamClusterReverseChannelService.handleMessage(connection, frame);
    }

    // A superseded connection is still open; what it asks is refused like a stranger's.
    #bindingOf(connection: DaemonConnection): DaemonBinding {
        const binding = teamClusterDaemonConnectionRegistry.bindingOf(connection);
        if (!binding) {
            throw ClusterDaemonErrors.Unauthorized();
        }
        return binding;
    }

    #hasLifecycleConnection(teamClusterId: string): boolean {
        return [...LIFECYCLE_PLANES].some((plane) => teamClusterReverseChannelService.hasDaemonConnection(teamClusterId, plane));
    }

    #clearDisconnect(teamClusterId: string): void {
        const timer = this.#disconnectTimers.get(teamClusterId);
        if (!timer) {
            return;
        }

        clearTimeout(timer);
        this.#disconnectTimers.delete(teamClusterId);
    }

    // A daemon that drops comes back within seconds as a rule, so the cluster is only marked
    // disconnected when neither lifecycle plane is back after the grace period.
    #scheduleDisconnect(teamClusterId: string, plane: TeamClusterDaemonSocketChannel): void {
        this.#clearDisconnect(teamClusterId);
        if (this.#hasLifecycleConnection(teamClusterId)) {
            return;
        }

        const timer = setTimeout(() => {
            this.#disconnectTimers.delete(teamClusterId);
            void this.#finalizeDisconnect(teamClusterId);
        }, DISCONNECT_GRACE_MS);
        timer.unref();
        this.#disconnectTimers.set(teamClusterId, timer);

        logger.warn(`Scheduling team cluster disconnect after daemon ${plane} link close teamClusterId=${teamClusterId} graceMs=${DISCONNECT_GRACE_MS}`);
    }

    async #finalizeDisconnect(teamClusterId: string): Promise<void> {
        if (this.#hasLifecycleConnection(teamClusterId)) {
            return;
        }

        try {
            await teamClusterLifecycleService.markDaemonDisconnected(teamClusterId);
        } catch {
            logger.warn(`Failed to mark team cluster disconnected after daemon link close teamClusterId=${teamClusterId}`);
        }
    }
}
