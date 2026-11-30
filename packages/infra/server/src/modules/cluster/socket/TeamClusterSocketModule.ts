import type { ISocketConnection } from '@modules/socket/socket/ISocketModule';
import { socketIOEmitter } from '@modules/socket/services/SocketIOEmitter';
import { socketIOEventRegistry } from '@modules/socket/services/SocketIOEventRegistry';
import BaseSocketModule from '@modules/socket/socket/BaseSocketModule';
import teamClusterHeartbeatMonitor from '@modules/cluster/services/team-cluster/TeamClusterHeartbeatMonitor';
import teamClusterLifecycleService from '@modules/cluster/services/team-cluster/TeamClusterLifecycleService';
import teamClusterReverseChannelService from '@modules/cluster/services/reverse-channel/TeamClusterReverseChannelService';
import TeamClusterDaemonFrameRouter from '@modules/cluster/socket/TeamClusterDaemonFrameRouter';
import type { TeamClusterDaemonMessage } from '@modules/cluster/socket/TeamClusterSocketProtocol';
import logger from '@shared/logger';
import { readPositiveIntegerEnv } from '@shared/utilities/env';
import {
    DaemonSocketEvent,
    TEAM_CLUSTER_DAEMON_SOCKET_CHANNEL,
    type TeamClusterDaemonRegisterPayload,
    type TeamClusterDaemonSocketChannel
} from '@voltstack/daemon-cluster-client';

const TEAM_CLUSTER_DAEMON_DISCONNECT_GRACE_MS = readPositiveIntegerEnv(
    'TEAM_CLUSTER_DAEMON_DISCONNECT_GRACE_MS',
    60_000
);

const LIFECYCLE_CHANNELS: TeamClusterDaemonSocketChannel[] = [
    TEAM_CLUSTER_DAEMON_SOCKET_CHANNEL.Control,
    TEAM_CLUSTER_DAEMON_SOCKET_CHANNEL.Heartbeat
];

class TeamClusterSocketModule extends BaseSocketModule {
    public readonly name = 'TeamClusterSocketModule';
    private readonly daemonStreamUnsubscribeFns: Array<() => void> = [];
    private readonly pendingDaemonDisconnectTimers = new Map<string, ReturnType<typeof setTimeout>>();
    private readonly daemonFrameRouter = new TeamClusterDaemonFrameRouter(
        (socketId, event, payload) => {
            this.emitToSocket(socketId, event, payload);
        },
        (teamClusterId) => {
            this.clearPendingDaemonDisconnect(teamClusterId);
        }
    );

    constructor() {
        super(socketIOEmitter, socketIOEventRegistry);
    }

    async onInit(): Promise<void> {
        teamClusterHeartbeatMonitor.start();
        this.daemonStreamUnsubscribeFns.push(...this.daemonFrameRouter.registerInboundStreamConsumers());
    }

    async onShutdown(): Promise<void> {
        for (const unsubscribe of this.daemonStreamUnsubscribeFns.splice(0)) {
            unsubscribe();
        }
        for (const timer of this.pendingDaemonDisconnectTimers.values()) {
            clearTimeout(timer);
        }
        this.pendingDaemonDisconnectTimers.clear();
        teamClusterHeartbeatMonitor.stop();
    }

    onConnection(connection: ISocketConnection): void {
        this.on<TeamClusterDaemonRegisterPayload>(
            connection.id,
            DaemonSocketEvent.TeamClusterDaemonRegister,
            async (conn, payload) => {
                await teamClusterLifecycleService.authenticateDaemonConnection(
                    payload.teamClusterId,
                    payload.daemonPassword
                );

                const channel = payload.channel ?? TEAM_CLUSTER_DAEMON_SOCKET_CHANNEL.Control;
                if (LIFECYCLE_CHANNELS.includes(channel)) {
                    this.clearPendingDaemonDisconnect(payload.teamClusterId);
                    await teamClusterLifecycleService.markDaemonConnected(payload.teamClusterId);
                }

                teamClusterReverseChannelService.registerDaemonConnection(conn.id, payload.teamClusterId, channel);
                this.emitToSocket(conn.id, DaemonSocketEvent.TeamClusterDaemonRegistered, {
                    teamClusterId: payload.teamClusterId,
                    channel
                });
            }
        );

        this.on<TeamClusterDaemonMessage>(
            connection.id,
            DaemonSocketEvent.TeamClusterDaemonMessage,
            async (_conn, payload) => {
                if (teamClusterReverseChannelService.isRegisteredDaemonSocket(connection.id)) {
                    if (payload.type === 'command') {
                        await this.daemonFrameRouter.handleCommand(connection.id, payload);
                        return;
                    }

                    if (await this.daemonFrameRouter.handleEvent(connection.id, payload)) {
                        return;
                    }
                }

                teamClusterReverseChannelService.handleMessage(connection.id, payload);
            }
        );

        this.onDisconnect(connection.id, async () => {
            const registration = teamClusterReverseChannelService.unregisterDaemonConnection(connection.id);
            if (registration && LIFECYCLE_CHANNELS.includes(registration.channel)) {
                this.scheduleDaemonDisconnect(registration.teamClusterId, registration.channel);
            }
        });
    }

    private hasLifecycleSocketConnection(teamClusterId: string): boolean {
        return LIFECYCLE_CHANNELS.some((channel) => teamClusterReverseChannelService.hasDaemonConnection(teamClusterId, channel));
    }

    private clearPendingDaemonDisconnect(teamClusterId: string): void {
        const timer = this.pendingDaemonDisconnectTimers.get(teamClusterId);
        if (!timer) {
            return;
        }

        clearTimeout(timer);
        this.pendingDaemonDisconnectTimers.delete(teamClusterId);
    }

    private scheduleDaemonDisconnect(teamClusterId: string, channel: TeamClusterDaemonSocketChannel): void {
        this.clearPendingDaemonDisconnect(teamClusterId);

        if (this.hasLifecycleSocketConnection(teamClusterId)) {
            return;
        }

        if (TEAM_CLUSTER_DAEMON_DISCONNECT_GRACE_MS <= 0) {
            void this.finalizeDaemonDisconnect(teamClusterId);
            return;
        }

        const timer = setTimeout(() => {
            this.pendingDaemonDisconnectTimers.delete(teamClusterId);
            void this.finalizeDaemonDisconnect(teamClusterId);
        }, TEAM_CLUSTER_DAEMON_DISCONNECT_GRACE_MS);
        timer.unref();
        this.pendingDaemonDisconnectTimers.set(teamClusterId, timer);

        logger.warn(
            `Scheduling team cluster disconnect after daemon ${channel} socket close teamClusterId=${teamClusterId} graceMs=${TEAM_CLUSTER_DAEMON_DISCONNECT_GRACE_MS}`
        );
    }

    private async finalizeDaemonDisconnect(teamClusterId: string): Promise<void> {
        if (this.hasLifecycleSocketConnection(teamClusterId)) {
            return;
        }

        try {
            await teamClusterLifecycleService.markDaemonDisconnected(teamClusterId);
        } catch {
            logger.warn(`Failed to mark team cluster disconnected after daemon socket close teamClusterId=${teamClusterId}`);
        }
    }
}

export default new TeamClusterSocketModule();
