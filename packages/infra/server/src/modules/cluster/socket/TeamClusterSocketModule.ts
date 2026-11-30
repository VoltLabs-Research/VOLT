import type { ISocketConnection } from '@modules/socket/socket/ISocketModule';
import { socketIOEmitter } from '@modules/socket/services/SocketIOEmitter';
import { socketIOEventRegistry } from '@modules/socket/services/SocketIOEventRegistry';
import { socketIORoomManager } from '@modules/socket/services/SocketIORoomManager';
import BaseSocketModule from '@modules/socket/socket/BaseSocketModule';
import TeamClusterEntity from '@modules/cluster/models/TeamCluster';
import { toTeamClusterLike, type TeamCluster } from '@modules/cluster/contracts/team-cluster';
import systemMetricsRepository from '@modules/system/services/SystemMetricsRepository';
import {
    TEAM_CLUSTER_METRICS_ALL_EVENT,
    TEAM_CLUSTER_METRICS_HISTORY_EVENT,
    TEAM_CLUSTER_SUBSCRIPTION_EVENT,
    getTeamClusterRoom,
    toTeamClusterClientMetrics
} from '@modules/cluster/socket/TeamClusterSocketProtocol';
import { TeamErrors } from '@volt/contracts/modules/team/errors';

interface SubscribeToTeamClusterSocketPayload {
    teamClusterIds: string[];
}

interface ClusterMetricsHistorySocketPayload {
    clusterId: string;
    minutes?: number;
}

class TeamClusterSocketModule extends BaseSocketModule {
    public readonly name = 'TeamClusterSocketModule';

    constructor() {
        super(socketIOEmitter, socketIORoomManager, socketIOEventRegistry);
    }

    onConnection(connection: ISocketConnection): void {
        this.on<SubscribeToTeamClusterSocketPayload>(
            connection.id,
            TEAM_CLUSTER_SUBSCRIPTION_EVENT,
            async (conn, payload) => {
                const previousTeamClusterIds = (conn.data.teamClusterIds as string[] | undefined) ?? [];
                const requestedIds = Array.from(new Set(payload.teamClusterIds));
                const nextSubscribedIds: string[] = [];

                for (const previousTeamClusterId of previousTeamClusterIds) {
                    if (!requestedIds.includes(previousTeamClusterId)) {
                        await this.leaveRoom(conn.id, getTeamClusterRoom(previousTeamClusterId));
                    }
                }

                for (const teamClusterId of requestedIds) {
                    const teamCluster = await this.findAuthorizedTeamCluster(conn, teamClusterId, 'You are not allowed to subscribe to this team cluster');
                    if (!teamCluster) {
                        continue;
                    }

                    await this.joinRoom(conn.id, getTeamClusterRoom(teamClusterId));
                    nextSubscribedIds.push(teamClusterId);
                    await this.emitLatestMetricsToSocket(conn.id, teamCluster);
                }

                conn.data.teamClusterIds = nextSubscribedIds;
            }
        );

        this.on<ClusterMetricsHistorySocketPayload>(
            connection.id,
            TEAM_CLUSTER_METRICS_HISTORY_EVENT,
            async (conn, payload) => {
                const teamCluster = await this.findAuthorizedTeamCluster(conn, payload.clusterId, 'You are not allowed to read metrics for this team cluster');
                if (!teamCluster) {
                    return;
                }

                const history = await systemMetricsRepository.getHistoryByClusterId(
                    teamCluster.id,
                    payload.minutes ?? 5
                );
                const mappedHistory = history.map((metric) => toTeamClusterClientMetrics(teamCluster, metric));

                this.emitToSocket(conn.id, TEAM_CLUSTER_METRICS_HISTORY_EVENT, {
                    clusterId: teamCluster.id,
                    history: mappedHistory
                });

                const latestMetric = mappedHistory[mappedHistory.length - 1];
                if (latestMetric) {
                    this.emitToSocket(conn.id, TEAM_CLUSTER_METRICS_ALL_EVENT, [latestMetric]);
                }
            }
        );

        this.onDisconnect(connection.id, async (conn) => {
            delete conn.data.teamClusterIds;
        });
    }

    private async findAuthorizedTeamCluster(
        conn: ISocketConnection,
        teamClusterId: string,
        forbiddenMessage: string
    ): Promise<TeamCluster | null> {
        const entity = await TeamClusterEntity.findOneBy({ id: teamClusterId });
        const teamCluster = entity ? toTeamClusterLike(entity) : null;

        if (!teamCluster || !new Set(conn.user?.teams ?? []).has(teamCluster.props.team)) {
            this.emitErrorToSocket(conn.id, TeamErrors.MembershipForbidden().message, forbiddenMessage);
            return null;
        }

        return teamCluster;
    }

    private async emitLatestMetricsToSocket(socketId: string, teamCluster: TeamCluster): Promise<void> {
        const latestMetric = await systemMetricsRepository.getLatestByClusterId(teamCluster.id);
        if (!latestMetric) {
            return;
        }

        this.emitToSocket(socketId, TEAM_CLUSTER_METRICS_ALL_EVENT, [
            toTeamClusterClientMetrics(teamCluster, latestMetric)
        ]);
    }
}

export default new TeamClusterSocketModule();
