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
import {
    TEAM_CLUSTER_DAEMON_CHANNEL_PATH,
    TEAM_CLUSTER_DAEMON_LINK,
    TEAM_CLUSTER_DAEMON_SOCKET_CHANNEL,
    type TeamClusterDaemonLifecycleCommand,
    type TeamClusterDaemonOutboundMessage,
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

// A buffer answer carries a whole object body in one frame, so the limit matches what the
// socket.io link allowed.
const MAX_DAEMON_FRAME_BYTES = 512 * 1024 * 1024;
const PING_INTERVAL_MS = 10_000;
// WebSocket's code for a server that could not take the connection. Its reason names no error code,
// so the daemon's link reads it as a drop and reconnects with its backoff.
const INTERNAL_ERROR_CLOSE = 1011;

// Either of these planes coming up marks a cluster connected. It goes disconnected when its heartbeats
// stop (TeamClusterHeartbeatMonitor), never on a close: a server restart or another instance would
// not see a close.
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
    constructor() {
        super();
        teamClusterHeartbeatMonitor.start();
    }

    // The daemon's link reads the gateway's ready frame, sent once this has run, as its plane being
    // bound. Readable sends it after a failed connect handler too, so a plane that could not be
    // taken is closed for the daemon to connect again.
    @OnConnect()
    async connected(@Connection() connection: DaemonConnection): Promise<void> {
        const binding = daemonBindingOf(connection.req);
        Object.assign(connection.data, binding);

        try {
            if (LIFECYCLE_PLANES.has(binding.plane)) {
                await teamClusterLifecycleService.markDaemonConnected(binding.teamClusterId);
            }
        } catch (error) {
            connection.close(INTERNAL_ERROR_CLOSE, 'connect failed');
            throw error;
        }

        teamClusterReverseChannelService.registerDaemonConnection(connection, binding.teamClusterId, binding.plane);
    }

    @OnDisconnect()
    disconnected(@Connection() connection: DaemonConnection): void {
        teamClusterReverseChannelService.unregisterDaemonConnection(connection);
    }

    @OnShutdown()
    shutdown(): void {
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
        if (!frame.payload) {
            throw ClusterDaemonErrors.LifecycleStatusInvalid();
        }

        return clusterDaemonLifecycleService.updateLifecycle(teamClusterId, frame.payload);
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

        await teamClusterDaemonEventRouter.route(binding, frame.event);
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
}
