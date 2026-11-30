import {
    analysisQuery,
    isAnalysisByTrajectoryQueryKey,
    patchAnalysisByTrajectoryQueries,
    KEYS
} from '../hooks/queries';
import { removeEntityFromList, snapshotQueries } from '@/shared/query/cache-utils';
import queryClient from '@/shared/query/query-client';
import type { PaginatedResponse } from '@voltstack/voltclient';
import type { Analysis } from '@volt/contracts/modules/analysis/domain';
import type {
    AnalysisCreatedSocketPayload,
    AnalysisStageChangedSocketPayload,
    AnalysisStatusChangedSocketPayload
} from '@/modules/socket/events/analysis';
import type { QueryDataSnapshot } from '@/shared/query/cache-utils';

type PatchAnalysisStatusInput = Pick<
    AnalysisStatusChangedSocketPayload,
    'analysisId' | 'status' | 'totalFrames' | 'artifactStatus' | 'expectedArtifacts' | 'stages' | 'childAnalyses'
>;

type PatchAnalysisExecutionInput = Pick<
    AnalysisStageChangedSocketPayload,
    'analysisId' | 'artifactStatus' | 'expectedArtifacts' | 'stages' | 'childAnalyses'
>;

interface FindCachedAnalysisByIdInput {
    analysisId: string;
    trajectoryId?: string;
    fallbackAnalyses?: Analysis[];
};

const getQueryKeyTrajectoryId = (queryKey: readonly unknown[]): string | undefined => {
    const params = queryKey.find((entry): entry is { trajectoryId: string } => {
        return typeof entry === 'object'
            && entry !== null
            && typeof (entry as { trajectoryId?: unknown }).trajectoryId === 'string';
    });

    return params?.trajectoryId;
};

const isCanvasAnalysesQueryKey = (queryKey: readonly unknown[]): boolean => {
    return queryKey.includes('canvas') && queryKey.includes('analyses');
};

const isAnalysisCacheQueryKey = (queryKey: readonly unknown[]): boolean => {
    return isAnalysisByTrajectoryQueryKey(queryKey)
        || isCanvasAnalysesQueryKey(queryKey)
        || (queryKey.includes('analysis') && ['list', 'infinite-list', 'detail'].some((segment) => queryKey.includes(segment)));
};

const patchCanvasAnalysesQueries = (
    updater: (page: PaginatedResponse<Analysis>) => PaginatedResponse<Analysis>
): void => {
    queryClient.setQueriesData<PaginatedResponse<Analysis>>(
        {
            predicate: (query) => isCanvasAnalysesQueryKey(query.queryKey)
        },
        (current) => current ? updater(current) : current
    );
};

export const snapshotAnalysisCaches = (): QueryDataSnapshot => {
    return snapshotQueries((query) => isAnalysisCacheQueryKey(query.queryKey));
};

export const cancelAnalysisCacheQueries = (): Promise<void> => {
    return queryClient.cancelQueries({
        predicate: (query) => isAnalysisCacheQueryKey(query.queryKey)
    });
};

export const removeAnalysisCaches = (analysisId: string): void => {
    const removeFromPage = (page: PaginatedResponse<Analysis>) => removeEntityFromList(page, analysisId);

    queryClient.removeQueries({ queryKey: KEYS.detail(analysisId) });

    analysisQuery.cache.patchAllLists(removeFromPage);
    analysisQuery.cache.patchAllInfiniteLists((current) => ({
        ...current,
        pages: current.pages.map(removeFromPage),
        pageParams: current.pageParams
    }));

    patchAnalysisByTrajectoryQueries(removeFromPage);
    patchCanvasAnalysesQueries(removeFromPage);
};

const upsertAnalysisCaches = (analysis: Analysis): void => {
    analysisQuery.cache.upsert(analysis);

    queryClient.getQueriesData<PaginatedResponse<Analysis>>({
        predicate: (query) => isAnalysisByTrajectoryQueryKey(query.queryKey)
    }).forEach(([queryKey, page]) => {
        if (!page) return;
        if (getQueryKeyTrajectoryId(queryKey) !== analysis.trajectory._id) return;

        const exists = page.items.some((a) => a._id === analysis._id);
        if (exists) {
            queryClient.setQueryData<PaginatedResponse<Analysis>>(queryKey, {
                ...page,
                items: page.items.map((a) => a._id === analysis._id ? {
                    ...a,
                    ...analysis
                } : a)
            });
            return;
        }

        const isFirstPage = (page.meta?.offset ?? 0) === 0;
        if (!isFirstPage) return;

        queryClient.setQueryData<PaginatedResponse<Analysis>>(queryKey, {
            ...page,
            items: [analysis, ...page.items].slice(0, page.meta.limit),
            meta: {
                ...page.meta,
                total: page.meta.total + 1
            }
        });
    });
};

export const upsertAnalysisFromSocketPayload = (data: AnalysisCreatedSocketPayload, trajectoryName: string): void => {
    upsertAnalysisCaches({
        _id: data.analysisId,
        plugin: data.pluginId,
        pluginDisplayName: data.pluginDisplayName,
        config: data.config,
        trajectory: {
            _id: data.trajectoryId,
            name: trajectoryName
        },
        team: data.teamId,
        // The event names neither the creator nor the clusters; the refetch below brings them.
        createdBy: '',
        computeClusterId: null,
        storageClusterId: null,
        pipelineStageHash: null,
        pipelineRunId: null,
        pipelineStageIndex: null,
        totalFrames: 0,
        startedAt: null,
        finishedAt: null,
        status: data.status,
        // A new analysis has produced nothing yet.
        artifactStatus: data.artifactStatus ?? 'pending',
        expectedArtifacts: data.expectedArtifacts ?? [],
        stages: [],
        childAnalyses: [],
        createdAt: data.createdAt,
        updatedAt: data.createdAt
    });

    void analysisQuery.cache.invalidate();
};

export const findCachedAnalysisById = ({ analysisId, trajectoryId, fallbackAnalyses = [] }: FindCachedAnalysisByIdInput): Analysis | undefined => {
    const fallbackMatch = fallbackAnalyses.find((analysis) => analysis._id === analysisId);
    if (fallbackMatch) {
        return fallbackMatch;
    }

    const detailMatch = queryClient.getQueryData<Analysis>(KEYS.detail(analysisId));
    if (detailMatch) {
        return detailMatch;
    }

    for (const [queryKey, page] of queryClient.getQueriesData<PaginatedResponse<Analysis>>({
        predicate: (query) => isAnalysisByTrajectoryQueryKey(query.queryKey)
    })) {
        if (trajectoryId && getQueryKeyTrajectoryId(queryKey) !== trajectoryId) {
            continue;
        }

        const match = page?.items.find((analysis) => analysis._id === analysisId);
        if (match) {
            return match;
        }
    }

    for (const [, page] of queryClient.getQueriesData<PaginatedResponse<Analysis>>({ queryKey: analysisQuery.QUERY_KEYS.lists() })) {
        const match = page?.items.find((analysis) => analysis._id === analysisId);
        if (match) {
            return match;
        }
    }

    return undefined;
};

const patchAnalysisCaches = (
    analysisId: string,
    patchEntity: (analysis: Analysis) => Analysis
): void => {
    const applyPatch = (analysis: Analysis): Analysis => {
        return analysis._id === analysisId ? patchEntity(analysis) : analysis;
    };
    const patchPage = (page: PaginatedResponse<Analysis>): PaginatedResponse<Analysis> => ({
        ...page,
        items: page.items.map(applyPatch)
    });

    queryClient.setQueryData<Analysis>(KEYS.detail(analysisId), (current) => {
        return current ? applyPatch(current) : current;
    });

    analysisQuery.cache.patchAllLists(patchPage);
    patchAnalysisByTrajectoryQueries(patchPage);
};

const ARTIFACT_STATUS_RANK: Record<string, number> = {
    pending: 0,
    generating: 1,
    uploading: 2,
    ready: 3,
    failed: 3
};

type ArtifactStatus = Analysis['artifactStatus'];

const mergeArtifactStatus = (current: ArtifactStatus, incoming: ArtifactStatus | undefined): ArtifactStatus => {
    if (incoming === undefined) return current;

    const currentRank = ARTIFACT_STATUS_RANK[current] ?? 0;
    const incomingRank = ARTIFACT_STATUS_RANK[incoming] ?? 0;
    return incomingRank >= currentRank ? incoming : current;
};

export const updateAnalysisStatusCaches = (patch: PatchAnalysisStatusInput): void => {
    patchAnalysisCaches(patch.analysisId, (analysis) => ({
        ...analysis,
        status: patch.status,
        totalFrames: patch.totalFrames ?? analysis.totalFrames,
        artifactStatus: mergeArtifactStatus(analysis.artifactStatus, patch.artifactStatus),
        expectedArtifacts: patch.expectedArtifacts ?? analysis.expectedArtifacts,
        stages: patch.stages ?? analysis.stages,
        childAnalyses: patch.childAnalyses ?? analysis.childAnalyses
    }));
};

export const updateAnalysisExecutionCaches = (patch: PatchAnalysisExecutionInput): void => {
    patchAnalysisCaches(patch.analysisId, (analysis) => ({
        ...analysis,
        artifactStatus: mergeArtifactStatus(analysis.artifactStatus, patch.artifactStatus),
        expectedArtifacts: patch.expectedArtifacts ?? analysis.expectedArtifacts,
        stages: patch.stages ?? analysis.stages,
        childAnalyses: patch.childAnalyses ?? analysis.childAnalyses
    }));
};
