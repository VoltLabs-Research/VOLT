import {
    analysisQuery,
    isAnalysisByTrajectoryQueryKey,
    patchAnalysisByTrajectoryQueries,
    KEYS
} from '../hooks/queries';
import { removeEntityFromList, snapshotQueries } from '@/shared/query/cache-utils';
import queryClient from '@/shared/query/query-client';
import type { PageOf } from '@pollium/readable-contracts/http';
import type { Analysis } from '@volt/contracts/modules/analysis/domain';
import type {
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
    updater: (page: PageOf<Analysis>) => PageOf<Analysis>
): void => {
    queryClient.setQueriesData<PageOf<Analysis>>(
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
    const removeFromPage = (page: PageOf<Analysis>) => removeEntityFromList(page, analysisId);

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

export const findCachedAnalysisById = ({ analysisId, trajectoryId, fallbackAnalyses = [] }: FindCachedAnalysisByIdInput): Analysis | undefined => {
    const fallbackMatch = fallbackAnalyses.find((analysis) => analysis._id === analysisId);
    if (fallbackMatch) {
        return fallbackMatch;
    }

    const detailMatch = queryClient.getQueryData<Analysis>(KEYS.detail(analysisId));
    if (detailMatch) {
        return detailMatch;
    }

    for (const [queryKey, page] of queryClient.getQueriesData<PageOf<Analysis>>({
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

    for (const [, page] of queryClient.getQueriesData<PageOf<Analysis>>({ queryKey: analysisQuery.QUERY_KEYS.lists() })) {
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
    const patchPage = (page: PageOf<Analysis>): PageOf<Analysis> => ({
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
