import { useClusterStore } from '../store/use-cluster-store';
import { useSelectedTeamId } from '@/modules/team/hooks/team/use-selected-team';
import { useTeamStore } from '@/modules/team/store/team/use-team-store';
import teamSocketRoomService from '@/modules/socket/services/team-room-service';
import {
    isClusterHistoryLoaded,
    setClusterHistoryQueryData,
    useClusterHistory,
    useClusterMetricsList
} from './queries';
import { emitWithReport } from '@/modules/socket/services/socket-emit-helpers';
import { SOCKET_CLUSTER_METRICS_EVENTS } from '@/modules/socket/events/cluster';
import { resolveClusterMetricId } from '../utils/resolve-cluster-metric-id';
import { useMemo, useCallback } from 'react';
import type { ClusterHistoryMetric } from '@volt/contracts/modules/cluster/domain';

interface ClusterMetricsHistory {
    clusterId: string;
    history: ClusterHistoryMetric[];
}

const useClusterMetrics = (options: { clusterId?: string | null } = {}) => {
    const selectedTeamId = useSelectedTeamId();

    const selectedClusterId = useClusterStore((state) => state.selectedClusterId);
    const isConnected = useClusterStore((state) => state.isConnected);
    const targetClusterId = options.clusterId ?? selectedClusterId;

    const clusters = useClusterMetricsList();
    const history = useClusterHistory(targetClusterId ?? '');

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

        const isTargetHistoryLoaded = isClusterHistoryLoaded(targetClusterId);
        if (isTargetHistoryLoaded) {
            return;
        }

        teamSocketRoomService.waitUntilSubscribed(targetTeamId)
            .then(() => {
                if (isClusterHistoryLoaded(targetClusterId)) {
                    return;
                }

                const currentTeamId = useTeamStore.getState().selectedTeamId;
                if (currentTeamId !== targetTeamId) {
                    return;
                }

                return emitWithReport<ClusterMetricsHistory>(SOCKET_CLUSTER_METRICS_EVENTS.METRICS_HISTORY, {
                    minutes,
                    clusterId: targetClusterId
                });
            })
            .then((answer) => {
                if (answer) setClusterHistoryQueryData(answer.history, answer.clusterId);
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
