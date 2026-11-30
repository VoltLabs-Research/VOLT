import queryClient from '@/shared/query/query-client';
import { teamClusterRoutes } from '@volt/contracts/modules/cluster/routes';
import { call } from '@pollium/readable-react/http/call';
import { getData, updateData } from '@pollium/readable-react/query/data';
import { fetchQuery, useQuery } from '@pollium/readable-react/query/useQuery';
import { useQuery as useLegacyQuery } from '@tanstack/react-query';
import type { PageOf } from '@pollium/readable-contracts/http';
import type { Poll } from '@pollium/readable-react/query/useQuery';
import type { UseQueryOptions } from '@tanstack/react-query';
import type { ClusterTransferJob, TeamCluster, TeamClusterLifecycleEvent } from '@volt/contracts/modules/cluster/domain';

// Every reader of a team's clusters asks for one page this big: a team never has more.
const TEAM_CLUSTERS_LIMIT = 100;

const TEAM_CLUSTERS_STALE_MS = 5 * 60 * 1000;

type TeamClustersPage = PageOf<TeamCluster>;

// The react-query copies the two user-edited files below still read.
const LEGACY_TEAM_CLUSTERS_KEY = ['team-clusters'];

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

    void queryClient.invalidateQueries({ queryKey: LEGACY_TEAM_CLUSTERS_KEY });
};

// PostAuthOnboarding and ClusterTransferModal are being edited by the user and still read these
// with react-query's shape; they move to useTeamClusters and useQuery(listTransferJobs) with them.
export const useTeamClustersQuery = (teamId: string, options?: Partial<UseQueryOptions<TeamClustersPage>>) => {
    return useLegacyQuery<TeamClustersPage>({
        queryKey: [...LEGACY_TEAM_CLUSTERS_KEY, 'byTeam', teamId],
        queryFn: () => call(teamClusterRoutes.list, teamClustersTarget(teamId)),
        enabled: Boolean(teamId),
        staleTime: TEAM_CLUSTERS_STALE_MS,
        ...options
    });
};

interface TransferJobsParams {
    teamId: string;
    teamClusterId: string;
    page: number;
    limit: number;
}

export const useTeamClusterTransferJobsQuery = (
    { teamId, teamClusterId, page, limit }: TransferJobsParams,
    options?: Partial<UseQueryOptions<PageOf<ClusterTransferJob>>>
) => {
    return useLegacyQuery<PageOf<ClusterTransferJob>>({
        queryKey: [...LEGACY_TEAM_CLUSTERS_KEY, 'transferJobs', teamId, teamClusterId, page, limit],
        queryFn: () => call(teamClusterRoutes.listTransferJobs, {
            path: { teamId, teamClusterId },
            query: { limit, offset: (page - 1) * limit }
        }),
        enabled: Boolean(teamId) && Boolean(teamClusterId),
        staleTime: 0,
        ...options
    });
};
