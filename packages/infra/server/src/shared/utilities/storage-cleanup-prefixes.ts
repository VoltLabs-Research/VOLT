import { TEAM_CLUSTER_OBJECT_STORE_BUCKET } from '@voltstack/daemon-cluster-client';

export interface StorageCleanupTarget {
    bucket: string;
    prefix: string;
}

export const getAnalysisStorageCleanupTargets = (
    trajectoryId: string,
    analysisId: string
): StorageCleanupTarget[] => {
    const analysisPrefix = `trajectory-${trajectoryId}/analysis-${analysisId}/`;

    return [
        {
            bucket: TEAM_CLUSTER_OBJECT_STORE_BUCKET.Plugins,
            prefix: `plugins/trajectory-${trajectoryId}/analysis-${analysisId}/`
        },
        {
            bucket: TEAM_CLUSTER_OBJECT_STORE_BUCKET.Plugins,
            prefix: analysisPrefix
        },
        {
            bucket: TEAM_CLUSTER_OBJECT_STORE_BUCKET.Models,
            prefix: analysisPrefix
        },
        {
            bucket: TEAM_CLUSTER_OBJECT_STORE_BUCKET.Rasterizer,
            prefix: analysisPrefix
        },
        {
            bucket: TEAM_CLUSTER_OBJECT_STORE_BUCKET.AnalysisLogs,
            prefix: analysisPrefix
        }
    ];
};

export const getTrajectoryStorageCleanupTargets = (trajectoryId: string): StorageCleanupTarget[] => {
    const trajectoryPrefix = `trajectory-${trajectoryId}/`;

    return [
        {
            bucket: TEAM_CLUSTER_OBJECT_STORE_BUCKET.Dumps,
            prefix: trajectoryPrefix
        },
        {
            bucket: TEAM_CLUSTER_OBJECT_STORE_BUCKET.Models,
            prefix: trajectoryPrefix
        },
        {
            bucket: TEAM_CLUSTER_OBJECT_STORE_BUCKET.Rasterizer,
            prefix: trajectoryPrefix
        },
        {
            bucket: TEAM_CLUSTER_OBJECT_STORE_BUCKET.Plugins,
            prefix: trajectoryPrefix
        },
        {
            bucket: TEAM_CLUSTER_OBJECT_STORE_BUCKET.Plugins,
            prefix: `plugins/trajectory-${trajectoryId}/`
        }
    ];
};
