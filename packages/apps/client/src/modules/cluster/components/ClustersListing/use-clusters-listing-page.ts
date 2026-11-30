import useClusterMetrics from '@/modules/cluster/hooks/use-cluster-metrics';
import { clusterCopy } from '@/modules/cluster/i18n/errors';
import { resolveClusterMetricId } from '@/modules/cluster/utils/resolve-cluster-metric-id';
import { transformClustersToRows } from '@/modules/cluster/utils/transform-cluster-row';
import useListingPages from '@/shared/ui/components/DocumentListing/use-listing-pages';
import { useSelectedTeamId } from '@/modules/team/hooks/team/use-selected-team';
import { teamClusterRoutes } from '@volt/contracts/modules/cluster/routes';
import { useMemo } from 'react';
import type { ClusterMetrics } from '@volt/contracts/modules/cluster/domain';
import type { ListingRows } from '@/shared/ui/components/DocumentListing/use-listing-pages';
import type { ServerRow } from '@/modules/cluster/utils/transform-cluster-row';

const PAGE_LIMIT = 20;

/** The team's clusters as listing rows, each with the live metrics the socket last sent for it. */
const useClustersListingPage = () => {
    const selectedTeamId = useSelectedTeamId();
    const metricsState = useClusterMetrics();
    const pages = useListingPages(teamClusterRoutes.list, {}, { limit: PAGE_LIMIT, copy: clusterCopy, enabled: Boolean(selectedTeamId) });

    const metricsByClusterId = useMemo<Record<string, ClusterMetrics>>(() => {
        return metricsState.clusters.reduce<Record<string, ClusterMetrics>>((acc, cluster) => {
            acc[resolveClusterMetricId(cluster)] = cluster;
            return acc;
        }, {});
    }, [metricsState.clusters]);

    const rows = useMemo<ListingRows<ServerRow>>(() => ({
        ...pages,
        data: transformClustersToRows(pages.data.map((cluster) => ({
            teamCluster: cluster,
            metrics: metricsByClusterId[cluster._id] ?? null,
            isMetricsConnected: metricsState.isConnected
        })))
    }), [metricsByClusterId, metricsState.isConnected, pages]);

    return { selectedTeamId, rows };
};

export default useClustersListingPage;
