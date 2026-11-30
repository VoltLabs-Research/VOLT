import { create } from 'zustand';
import type { ClusterHistoryMetric, ClusterMetrics } from '@volt/contracts/modules/cluster/domain';
import { resolveClusterMetricId } from '../utils/resolve-cluster-metric-id';

const MAX_HISTORY_POINTS = 60;

interface ClusterMetricsState {
    // The latest metrics of every cluster the socket watches.
    metrics: ClusterMetrics[];
    history: Record<string, ClusterMetrics[]>;
    historyLoaded: Record<string, boolean>;
}

/**
 * Cluster metrics exist only on the browser channel: metrics:all frames and the metrics:history
 * request. No endpoint answers them, so they live here instead of in readable-react's answers.
 */
const useClusterMetricsStore = create<ClusterMetricsState>(() => ({
    metrics: [],
    history: {},
    historyLoaded: {}
}));

const NO_HISTORY: ClusterMetrics[] = [];

export const useClusterMetricsList = (): ClusterMetrics[] => useClusterMetricsStore((state) => state.metrics);

export const useClusterHistory = (clusterId: string): ClusterMetrics[] => useClusterMetricsStore((state) => state.history[clusterId] ?? NO_HISTORY);

export const isClusterHistoryLoaded = (clusterId: string): boolean => useClusterMetricsStore.getState().historyLoaded[clusterId] === true;

const trimHistory = (history: ClusterMetrics[]): ClusterMetrics[] => {
    return history.length > MAX_HISTORY_POINTS
        ? history.slice(-MAX_HISTORY_POINTS)
        : history;
};

const mergeClusterMetrics = (
    previous: ClusterMetrics[],
    updates: ClusterMetrics[]
): ClusterMetrics[] => {
    const metricsByClusterId = new Map<string, ClusterMetrics>();

    for (const metric of previous) {
        metricsByClusterId.set(resolveClusterMetricId(metric), metric);
    }

    for (const metric of updates) {
        metricsByClusterId.set(resolveClusterMetricId(metric), metric);
    }

    return [...metricsByClusterId.values()];
};

const appendClusterHistoryMetric = (
    history: ClusterMetrics[],
    metric: ClusterMetrics
): ClusterMetrics[] => {
    const lastMetric = history[history.length - 1];
    const nextHistory = [...history];

    if (lastMetric?.timestamp && metric.timestamp) {
        const lastTimestamp = new Date(lastMetric.timestamp).getTime();
        const nextTimestamp = new Date(metric.timestamp).getTime();

        if (lastTimestamp === nextTimestamp && lastMetric.serverId === metric.serverId) {
            nextHistory[nextHistory.length - 1] = metric;
            return trimHistory(nextHistory);
        }
    }

    nextHistory.push(metric);
    return trimHistory(nextHistory);
};

export const setClusterMetricsQueryData = (
    clusters: ClusterMetrics[]
) => {
    useClusterMetricsStore.setState((state) => {
        const history = { ...state.history };
        for (const cluster of clusters) {
            const clusterId = resolveClusterMetricId(cluster);
            history[clusterId] = appendClusterHistoryMetric(history[clusterId] ?? [], cluster);
        }

        return {
            metrics: mergeClusterMetrics(state.metrics, clusters),
            history
        };
    });
};

export const setClusterHistoryQueryData = (
    history: ClusterHistoryMetric[],
    clusterId: string
) => {
    const nextHistory = trimHistory(history);
    const latestMetric = nextHistory[nextHistory.length - 1];

    useClusterMetricsStore.setState((state) => ({
        history: {
            ...state.history,
            [clusterId]: nextHistory
        },
        historyLoaded: {
            ...state.historyLoaded,
            [clusterId]: true
        }
    }));

    if (latestMetric) {
        setClusterMetricsQueryData([latestMetric]);
    }
};

export const resetClusterHistoryQuery = () => {
    useClusterMetricsStore.setState({
        history: {},
        historyLoaded: {}
    });
};

