import { teamClusterService } from '@/modules/cluster/api/service';
import queryClient from '@/shared/query/query-client';
import { buildKeys } from '@/shared/query/query-keys';
import { createMutation, withSuccess } from '@/shared/query/create-mutation';
import { createQuery } from '@/shared/query/create-query';
import type { MutationOptions } from '@/shared/query/create-mutation';
import type { QueryOptions } from '@/shared/query/create-query';
import type { QueryKey } from '@tanstack/react-query';
import type {
    CreateTeamClusterParams,
    CreateTeamClusterTransferRequestParams,
    DeleteTeamClusterParams,
    ListTeamClusterTransferJobsParams,
    ListTeamClusterTransferJobsResponse,
    ListTeamClustersParams,
    ListTeamClustersResponse,
    RegenerateTeamClusterEnrollmentTokenParams,
    UpdateTeamClusterQueueConcurrencyParams,
    UpdateTeamClusterRoleParams
} from '@/modules/cluster/api/service';
import type { CreateTeamClusterResponse, CreateTeamClusterTransferRequestResponse, DeleteTeamClusterResponse, RegenerateTeamClusterEnrollmentTokenResponse,  UpdateTeamClusterQueueConcurrencyResponse, UpdateTeamClusterRoleResponse } from '@volt/contracts/modules/cluster/domain';
import type { ClusterResourceLimits, TeamCluster, TeamClusterLifecycleEvent } from '@volt/contracts/modules/cluster/domain';

interface TeamClusterQueryKeyMap {
    byTeam: string;
    listingByTeam: string;
    resourceLimits: {
        teamId: string;
        teamClusterId: string;
    };
    transferJobs: ListTeamClusterTransferJobsParams;
}

const TEAM_CLUSTER_STALE_TIME = 5 * 60 * 1000;

export const TEAM_CLUSTER_QUERY_KEYS = buildKeys<TeamClusterQueryKeyMap>('team-clusters');

export const teamClusterListQueryKeys = (teamId: string): QueryKey[] => [
    TEAM_CLUSTER_QUERY_KEYS.byTeam(teamId),
    TEAM_CLUSTER_QUERY_KEYS.listingByTeam(teamId)
];

const mergeTeamClusterTransferState = (current: TeamCluster | undefined, incoming: TeamCluster): TeamCluster => {
    if (incoming.activeTransfers !== undefined) {
        return incoming;
    }

    if (!current?.activeTransfers) {
        return incoming;
    }

    return {
        ...incoming,
        activeTransfers: current.activeTransfers
    };
};

const teamClustersQuery = createQuery(TEAM_CLUSTER_QUERY_KEYS.byTeam, (teamId: string) => {
    const params: ListTeamClustersParams = {
        teamId,
        page: 1,
        limit: 100
    };

    return teamClusterService.listByTeamId(params);
});

// Read by the route guards outside React; these go with the rest of this file when cluster moves to readable-react.
export const getLoadedTeamClusters = (teamId: string): ListTeamClustersResponse | undefined => {
    return queryClient.getQueryData<ListTeamClustersResponse>(TEAM_CLUSTER_QUERY_KEYS.byTeam(teamId));
};

export const loadTeamClusters = (teamId: string): Promise<ListTeamClustersResponse> => {
    return teamClustersQuery.fetch(teamId, { staleTime: TEAM_CLUSTER_STALE_TIME });
};

export const useTeamClustersQuery = (teamId: string, options?: QueryOptions<ListTeamClustersResponse>) => {
    return teamClustersQuery(teamId, {
        enabled: Boolean(teamId),
        staleTime: TEAM_CLUSTER_STALE_TIME,
        ...options
    });
};

export const useClusterResourceLimitsQuery = createQuery<{ teamId: string; teamClusterId: string }, ClusterResourceLimits>(
    TEAM_CLUSTER_QUERY_KEYS.resourceLimits,
    async ({ teamId, teamClusterId }) => {
        const result = await teamClusterService.getResourceLimits({
            teamId,
            teamClusterId
        });
        return result.resourceLimits;
    }
);

const invalidateTeamClustersQuery = (teamId: string) => {
    return Promise.all(teamClusterListQueryKeys(teamId).map((queryKey) => {
        return queryClient.invalidateQueries({ queryKey });
    }));
};

const upsertTeamClusterQueryData = (teamId: string, teamCluster: TeamCluster) => {
    queryClient.setQueryData<ListTeamClustersResponse>(TEAM_CLUSTER_QUERY_KEYS.byTeam(teamId), (current) => {
        if (!current) {
            return {
                items: [teamCluster],
                meta: { total: 1, limit: 100, offset: 0 }
            };
        }

        const existingCluster = current.items.find((cluster) => cluster._id === teamCluster._id);
        const exists = Boolean(existingCluster);
        const mergedTeamCluster = mergeTeamClusterTransferState(existingCluster, teamCluster);

        const total = exists ? current.meta.total : current.meta.total + 1;

        return {
            ...current,
            items: exists
                ? current.items.map((cluster) => cluster._id === teamCluster._id ? mergedTeamCluster : cluster)
                : [mergedTeamCluster, ...current.items],
            meta: { ...current.meta, total }
        };
    });
};

const removeTeamClusterQueryData = (teamId: string, teamClusterId: string) => {
    queryClient.setQueryData<ListTeamClustersResponse>(TEAM_CLUSTER_QUERY_KEYS.byTeam(teamId), (current) => {
        if (!current) {
            return current;
        }

        const nextItems = current.items.filter((cluster) => cluster._id !== teamClusterId);
        const wasRemoved = nextItems.length !== current.items.length;
        const total = wasRemoved ? Math.max(0, current.meta.total - 1) : current.meta.total;

        return {
            ...current,
            items: nextItems,
            meta: { ...current.meta, total }
        };
    });
};

export const applyTeamClusterLifecycleEvent = (event: TeamClusterLifecycleEvent) => {
    if (event.deleted) {
        removeTeamClusterQueryData(event.teamId, event.teamClusterId);
        return;
    }

    if (event.teamCluster) {
        upsertTeamClusterQueryData(event.teamId, event.teamCluster);
    }
};

export const useCreateTeamClusterMutation = (options?: MutationOptions<CreateTeamClusterResponse, CreateTeamClusterParams>) => {
    return createMutation<CreateTeamClusterResponse, CreateTeamClusterParams>(teamClusterService.create)({
        ...options,
        onSuccess: withSuccess((data, variables) => {
            upsertTeamClusterQueryData(variables.teamId, data.teamCluster);
        }, options)
    });
};

export const useDeleteTeamClusterMutation = (options?: MutationOptions<DeleteTeamClusterResponse, DeleteTeamClusterParams>) => {
    return createMutation<DeleteTeamClusterResponse, DeleteTeamClusterParams>(teamClusterService.deleteById)({
        ...options,
        onSuccess: withSuccess((data, variables) => {
            if (data.deleted) {
                removeTeamClusterQueryData(variables.teamId, variables.teamClusterId);
                return;
            }

            if (data.teamCluster) {
                upsertTeamClusterQueryData(variables.teamId, data.teamCluster);
            }
        }, options)
    });
};

const transferJobsQuery = createQuery(
    TEAM_CLUSTER_QUERY_KEYS.transferJobs,
    teamClusterService.listTransferJobs
);

const invalidateTeamClusterTransferJobsQuery = () => {
    return queryClient.invalidateQueries({
        queryKey: [...TEAM_CLUSTER_QUERY_KEYS.prefix(), 'transferJobs']
    });
};

export const useTeamClusterTransferJobsQuery = (
    params: ListTeamClusterTransferJobsParams,
    options?: QueryOptions<ListTeamClusterTransferJobsResponse>
) => {
    return transferJobsQuery(params, {
        enabled: Boolean(params.teamId) && Boolean(params.teamClusterId),
        staleTime: 0,
        ...options
    });
};

export const useRegenerateTeamClusterEnrollmentTokenMutation = (
    options?: MutationOptions<RegenerateTeamClusterEnrollmentTokenResponse, RegenerateTeamClusterEnrollmentTokenParams>
) => {
    return createMutation<RegenerateTeamClusterEnrollmentTokenResponse, RegenerateTeamClusterEnrollmentTokenParams>(
        teamClusterService.regenerateEnrollmentToken
    )(options);
};

export const useUpdateTeamClusterQueueConcurrencyMutation = (
    options?: MutationOptions<UpdateTeamClusterQueueConcurrencyResponse, UpdateTeamClusterQueueConcurrencyParams>
) => {
    return createMutation<UpdateTeamClusterQueueConcurrencyResponse, UpdateTeamClusterQueueConcurrencyParams>(
        teamClusterService.updateQueueConcurrency
    )({
        ...options,
        onSuccess: withSuccess((data, variables) => {
            upsertTeamClusterQueryData(variables.teamId, data.teamCluster);
        }, options)
    });
};

export const useUpdateTeamClusterRoleMutation = (
    options?: MutationOptions<UpdateTeamClusterRoleResponse, UpdateTeamClusterRoleParams>
) => {
    return createMutation<UpdateTeamClusterRoleResponse, UpdateTeamClusterRoleParams>(
        teamClusterService.updateRole
    )({
        ...options,
        onSuccess: withSuccess((data, variables) => {
            upsertTeamClusterQueryData(variables.teamId, data.teamCluster);
        }, options)
    });
};

export const useCreateTeamClusterTransferRequestMutation = (
    options?: MutationOptions<CreateTeamClusterTransferRequestResponse, CreateTeamClusterTransferRequestParams>
) => {
    return createMutation<CreateTeamClusterTransferRequestResponse, CreateTeamClusterTransferRequestParams>(
        teamClusterService.createTransferRequest
    )({
        ...options,
        onSuccess: withSuccess((_, variables) => {
            void invalidateTeamClusterTransferJobsQuery();
            void invalidateTeamClustersQuery(variables.teamId);
        }, options)
    });
};
