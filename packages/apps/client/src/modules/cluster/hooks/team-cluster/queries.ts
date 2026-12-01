import { teamClusterRoutes } from '@volt/contracts/modules/cluster/routes';
import { getData, updateData } from '@pollium/readable-react/query/data';
import { fetchQuery, useQuery } from '@pollium/readable-react/query/useQuery';
import type { PageOf } from '@pollium/readable-contracts/http';
import type { Poll } from '@pollium/readable-react/query/useQuery';
import type { TeamCluster, TeamClusterLifecycleEvent } from '@volt/contracts/modules/cluster/domain';

// Every reader of a team's clusters asks for one page this big: a team never has more.
const TEAM_CLUSTERS_LIMIT = 100;

const TEAM_CLUSTERS_STALE_MS = 5 * 60 * 1000;

type TeamClustersPage = PageOf<TeamCluster>;

const teamClustersTarget = (teamId: string) => ({
    path: { teamId },
    query: { limit: TEAM_CLUSTERS_LIMIT }
});

interface TeamClustersOptions {
    pollMs?: Poll<TeamClustersPage>;
}

/** A team's clusters; waits while there is no team. */
export const useTeamClusters = (teamId: string | null | undefined, { pollMs }: TeamClustersOptions = {}) => {
    return useQuery(teamClusterRoutes.list, teamId ? teamClustersTarget(teamId) : null, {
        staleMs: TEAM_CLUSTERS_STALE_MS,
        pollMs
    });
};

// Read by the route guards outside React.
export const getLoadedTeamClusters = (teamId: string): TeamClustersPage | undefined => {
    return getData(teamClusterRoutes.list, teamClustersTarget(teamId));
};

export const loadTeamClusters = (teamId: string): Promise<TeamClustersPage> => {
    return fetchQuery(teamClusterRoutes.list, teamClustersTarget(teamId), { staleMs: TEAM_CLUSTERS_STALE_MS });
};

export const useClusterResourceLimits = (teamId: string | null | undefined, teamClusterId: string | null, enabled = true) => {
    return useQuery(
        teamClusterRoutes.getResourceLimits,
        teamId && teamClusterId ? { path: { teamId, teamClusterId } } : null,
        { enabled, select: (answer) => answer.resourceLimits }
    );
};

// A lifecycle event carries no transfers; the ones already on screen stay.
const mergeTeamClusterTransferState = (current: TeamCluster | undefined, incoming: TeamCluster): TeamCluster => {
    if (incoming.activeTransfers !== undefined || !current?.activeTransfers) {
        return incoming;
    }

    return { ...incoming, activeTransfers: current.activeTransfers };
};

const upsertTeamCluster = (page: TeamClustersPage, teamCluster: TeamCluster, offset: number): TeamClustersPage | undefined => {
    const existing = page.items.find((cluster) => cluster._id === teamCluster._id);

    if (existing) {
        const merged = mergeTeamClusterTransferState(existing, teamCluster);
        return { ...page, items: page.items.map((cluster) => cluster._id === teamCluster._id ? merged : cluster) };
    }

    // A new cluster goes on top of the first page; the later pages only count it.
    return {
        items: offset === 0 ? [teamCluster, ...page.items] : page.items,
        meta: { ...page.meta, total: page.meta.total + 1 }
    };
};

const removeTeamCluster = (page: TeamClustersPage, teamClusterId: string): TeamClustersPage | undefined => {
    const items = page.items.filter((cluster) => cluster._id !== teamClusterId);
    if (items.length === page.items.length) return undefined;

    return { items, meta: { ...page.meta, total: Math.max(0, page.meta.total - 1) } };
};

/** A cluster created, changed or removed reaches every loaded page of its team's clusters. */
export const applyTeamClusterLifecycleEvent = (event: TeamClusterLifecycleEvent) => {
    updateData(teamClusterRoutes.list, (page, target) => {
        if (target.path?.teamId !== event.teamId) return undefined;
        if (event.deleted) return removeTeamCluster(page, event.teamClusterId);
        return event.teamCluster ? upsertTeamCluster(page, event.teamCluster, page.meta.offset) : undefined;
    });
};
