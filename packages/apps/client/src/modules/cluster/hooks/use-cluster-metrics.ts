import { useClusterStore } from '../store/use-cluster-store';
import { useSelectedTeamId } from '@/modules/team/hooks/team/use-selected-team';
import { useTeamStore } from '@/modules/team/store/team/use-team-store';
import teamSocketRoomService from '@/modules/socket/services/team-room-service';
import {
    clusterHistoryLoadedQuery,
    clusterHistoryQuery,
    clusterMetricsQuery
} from './queries';
import { emitWithReport } from '@/modules/socket/services/socket-emit-helpers';
import { SOCKET_CLUSTER_METRICS_EVENTS } from '@/modules/socket/events/cluster';
import { resolveClusterMetricId } from '../utils/resolve-cluster-metric-id';
import { useMemo, useCallback } from 'react';

const useClusterMetrics = (options: { clusterId?: string | null } = {}) => {
    const selectedTeamId = useSelectedTeamId();

    const selectedClusterId = useClusterStore((state) => state.selectedClusterId);
    const isConnected = useClusterStore((state) => state.isConnected);
    const targetClusterId = options.clusterId ?? selectedClusterId;

    const { data: clusters = [] } = clusterMetricsQuery(undefined);
    const historyClusterId = targetClusterId ?? '';
    const { data: history = [] } = clusterHistoryQuery(historyClusterId);

    const metrics = useMemo(() => {
        if (!clusters.length) return null;
        return clusters.find((cluster) => resolveClusterMetricId(cluster) === targetClusterId) || null;
    }, [clusters, targetClusterId]);

    const handleRequestHistory = useCallback((minutes: number, clusterId?: string | null) => {
        const targetClusterId = clusterId ?? useClusterStore.getState().selectedClusterId;
        if (!targetClusterId) {
            return;
        }

        const targetTeamId = selectedTeamId;
        if (!targetTeamId) {
            return;
        }

        const isTargetHistoryLoaded = clusterHistoryLoadedQuery.get(targetClusterId);
        if (isTargetHistoryLoaded) {
            return;
        }

        teamSocketRoomService.waitUntilSubscribed(targetTeamId)
            .then(() => {
                if (clusterHistoryLoadedQuery.get(targetClusterId)) {
                    return;
                }

                const currentTeamId = useTeamStore.getState().selectedTeamId;
                if (currentTeamId !== targetTeamId) {
                    return;
                }

                return emitWithReport(SOCKET_CLUSTER_METRICS_EVENTS.METRICS_HISTORY, { minutes, clusterId: targetClusterId });
            })
            .catch(console.warn);
    }, [selectedTeamId]);

    return {
        metrics,
        clusters,
        isConnected,
        history,
        requestHistory: handleRequestHistory
    };
};

export default useClusterMetrics;
