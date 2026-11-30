import { teamClusterService } from '@/modules/cluster/api/service';
import useClusterMetrics from '@/modules/cluster/hooks/use-cluster-metrics';
import { TEAM_CLUSTER_QUERY_KEYS } from '@/modules/cluster/hooks/team-cluster/queries';
import { useSelectedTeamId } from '@/modules/team/hooks/team/use-selected-team';
import { resolveClusterMetricId } from '@/modules/cluster/utils/resolve-cluster-metric-id';
import { transformClustersToRows } from '@/modules/cluster/utils/transform-cluster-row';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo } from 'react';
import type { ListTeamClustersParams } from '@/modules/cluster/api/service';
import type { ClusterMetrics } from '@volt/contracts/modules/cluster/domain';
import type { TeamCluster } from '@volt/contracts/modules/cluster/domain';
import type { ServerRow } from '@/modules/cluster/utils/transform-cluster-row';
import { createEmptyPaginatedResponse } from '@/shared/pagination/create-empty-paginated-response';
import type { PaginatedResponse } from '@voltstack/voltclient';
import type { PaginationParams } from '@/shared/ui/hooks/use-pagination-params';
import type { InfiniteData } from '@tanstack/react-query';

type ClusterListingCache = InfiniteData<PaginatedResponse<ServerRow>, number>;

const useClustersListingPage = () => {
    const queryClient = useQueryClient();
    const selectedTeamId = useSelectedTeamId();
    const metricsState = useClusterMetrics();

    const metricsByClusterId = useMemo<Record<string, ClusterMetrics>>(() => {
        return metricsState.clusters.reduce<Record<string, ClusterMetrics>>((acc, cluster) => {
            const clusterId = resolveClusterMetricId(cluster);
            acc[clusterId] = cluster;
            return acc;
        }, {});
    }, [metricsState.clusters]);

    const mapClustersToRows = useCallback((clusters: TeamCluster[]): ServerRow[] => {
        return transformClustersToRows(clusters.map((cluster) => ({
            teamCluster: cluster,
            metrics: metricsByClusterId[cluster._id] ?? null,
            isMetricsConnected: metricsState.isConnected
        })));
    }, [metricsByClusterId, metricsState.isConnected]);

    useEffect(() => {
        if (!selectedTeamId) {
            return;
        }

        queryClient.setQueriesData<ClusterListingCache>({
            queryKey: TEAM_CLUSTER_QUERY_KEYS.listingByTeam(selectedTeamId)
        }, (cachedData) => {
            if (!cachedData?.pages) {
                return cachedData;
            }

            return {
                ...cachedData,
                pages: cachedData.pages.map((page) => ({
                    ...page,
                    items: mapClustersToRows(page.items.map((row) => row.teamCluster))
                }))
            };
        });
    }, [mapClustersToRows, queryClient, selectedTeamId]);

    const fetchClusters = useCallback(async (params: PaginationParams): Promise<PaginatedResponse<ServerRow>> => {
        const page = params.page ?? 1;
        const limit = params.limit ?? 20;

        if (!selectedTeamId) {
            return createEmptyPaginatedResponse<ServerRow>({
                page,
                limit
            });
        }

        const query: ListTeamClustersParams = {
            teamId: selectedTeamId,
            page,
            limit
        };

        const search = params.search?.trim();
        if (search) {
            query.search = search;
        }

        const response = await teamClusterService.listByTeamId(query);

        return {
            ...response,
            items: mapClustersToRows(response.items)
        };
    }, [mapClustersToRows, selectedTeamId]);

    return {
        selectedTeamId,
        fetchClusters
    };
};

export default useClustersListingPage;
