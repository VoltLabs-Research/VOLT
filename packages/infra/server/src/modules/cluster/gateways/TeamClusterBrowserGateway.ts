import { OnMessage, Payload } from '@pollium/readable/gateway/Gateway';
import { Connection } from '@pollium/readable/gateway/Connection';
import TeamClusterEntity from '@modules/cluster/models/TeamCluster';
import { toTeamClusterLike, type TeamCluster } from '@modules/cluster/contracts/team-cluster';
import {
    TEAM_CLUSTER_METRICS_ALL_EVENT,
    TEAM_CLUSTER_METRICS_HISTORY_EVENT,
    TEAM_CLUSTER_SUBSCRIPTION_EVENT,
    teamClusterRoom,
    toTeamClusterClientMetrics,
    type TeamClusterClientMetrics
} from '@modules/cluster/services/team-cluster/team-cluster-room';
import systemMetricsRepository from '@modules/system/services/SystemMetricsRepository';
import { BrowserChannel, BrowserGateway, type BrowserConnection } from '@shared/realtime/browser-channel';
import { TeamErrors } from '@volt/contracts/modules/team/errors';

interface SubscribeToTeamClusterPayload{
    teamClusterIds: string[];
}

interface ClusterMetricsHistoryPayload{
    clusterId: string;
    minutes?: number;
}

export interface ClusterMetricsHistory{
    clusterId: string;
    history: TeamClusterClientMetrics[];
}

const HISTORY_MINUTES = 5;

// A tab watches the clusters it shows: their lifecycle and their live metrics, for the user's teams.
@BrowserChannel()
export default class TeamClusterBrowserGateway extends BrowserGateway{
    // The whole set each time: the clusters it no longer names are left, the ones it may not read are skipped.
    @OnMessage(TEAM_CLUSTER_SUBSCRIPTION_EVENT)
    async subscribe(@Connection() connection: BrowserConnection, @Payload() payload: SubscribeToTeamClusterPayload): Promise<void>{
        const requested = [...new Set(payload.teamClusterIds)];
        for (const previous of connection.data.teamClusterIds ?? []) {
            if (!requested.includes(previous)) this.connections.leave(connection, teamClusterRoom(previous));
        }

        const subscribed: string[] = [];
        for (const teamClusterId of requested) {
            const teamCluster = await this.#readable(connection, teamClusterId);
            if (!teamCluster) continue;

            this.connections.join(connection, teamClusterRoom(teamClusterId));
            subscribed.push(teamClusterId);

            const latest = await systemMetricsRepository.getLatestByClusterId(teamCluster.id);
            if (latest) connection.send(TEAM_CLUSTER_METRICS_ALL_EVENT, [toTeamClusterClientMetrics(teamCluster, latest)]);
        }
        connection.data.teamClusterIds = subscribed;
    }

    // Answers the history; its latest point also goes out as metrics:all, which the live view draws.
    @OnMessage(TEAM_CLUSTER_METRICS_HISTORY_EVENT)
    async history(@Connection() connection: BrowserConnection, @Payload() payload: ClusterMetricsHistoryPayload): Promise<ClusterMetricsHistory>{
        const teamCluster = await this.#readable(connection, payload.clusterId);
        if (!teamCluster) throw TeamErrors.MembershipForbidden();

        const history = (await systemMetricsRepository.getHistoryByClusterId(teamCluster.id, payload.minutes ?? HISTORY_MINUTES))
            .map((metric) => toTeamClusterClientMetrics(teamCluster, metric));

        const latest = history[history.length - 1];
        if (latest) connection.send(TEAM_CLUSTER_METRICS_ALL_EVENT, [latest]);

        return {
            clusterId: teamCluster.id,
            history
        };
    }

    async #readable(connection: BrowserConnection, teamClusterId: string): Promise<TeamCluster | null>{
        const teams = connection.data.user?.teams;
        if (!teams) return null;

        const entity = await TeamClusterEntity.findOneBy({ id: teamClusterId });
        const teamCluster = entity ? toTeamClusterLike(entity) : null;
        return teamCluster && teams.includes(teamCluster.props.team) ? teamCluster : null;
    }
}
