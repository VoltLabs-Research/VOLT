import sceneArtifactService from '../../api/services/scene-artifacts-service';
import { useQueries } from '@tanstack/react-query';
import { buildKeys } from '@/shared/query/query-keys';
import { createQuery } from '@/shared/query/create-query';
import { snapshotQueries } from '@/shared/query/cache-utils';
import queryClient from '@/shared/query/query-client';
import { currentCanvasDataAccess, currentAccessKey } from '@/modules/canvas/api/access/use-canvas-access-store';
import type { PaginatedResponse } from '@voltstack/voltclient';
import type { QueryDataSnapshot } from '@/shared/query/cache-utils';
import type { SceneArtifact } from '@volt/contracts/modules/trajectory/domain';
import type {
    ListSceneArtifactsInput,
    RenderableExposurePayload
} from '../../api/services/scene-artifacts-service';

type SceneArtifactsPage = PaginatedResponse<SceneArtifact | RenderableExposurePayload>;

const BASE_KEY = 'trajectory';

const KEYS = buildKeys<{
    sceneArtifacts: ListSceneArtifactsInput;
}>(BASE_KEY);

const isSceneArtifactsQueryKey = (queryKey: readonly unknown[]): boolean => {
    return queryKey.some((entry) => entry === BASE_KEY)
        && queryKey.some((entry) => entry === 'sceneArtifacts');
};

const getSceneArtifactAnalysisId = (item: SceneArtifact | RenderableExposurePayload): string | undefined => {
    if ('exposureId' in item) {
        return item.analysisId;
    }

    const analysis = item.analysis;
    if (typeof analysis === 'string') {
        return analysis;
    }

    return analysis?._id;
};

const removeAnalysisItemsFromSceneArtifactPage = (
    page: SceneArtifactsPage,
    analysisId: string
): SceneArtifactsPage => {
    const items = page.items.filter((item) => getSceneArtifactAnalysisId(item) !== analysisId);
    const removedCount = page.items.length - items.length;

    if (removedCount === 0) {
        return page;
    }

    return {
        ...page,
        items,
        meta: {
            ...page.meta,
            total: Math.max(0, page.meta.total - removedCount)
        }
    };
};

const getSceneArtifactsKey = (params: ListSceneArtifactsInput) =>
    currentAccessKey(KEYS.sceneArtifacts(params));

const fetchSceneArtifacts = (params: ListSceneArtifactsInput): Promise<SceneArtifactsPage> => {
    return currentCanvasDataAccess().listSceneArtifacts(params);
};

export const sceneArtifactsQuery = createQuery(getSceneArtifactsKey, fetchSceneArtifacts);

export const invalidateSceneArtifacts = (): Promise<void> => {
    return queryClient.invalidateQueries({
        queryKey: currentAccessKey(KEYS.sceneArtifacts())
    });
};

export const snapshotSceneArtifactCaches = (): QueryDataSnapshot => {
    return snapshotQueries((query) => isSceneArtifactsQueryKey(query.queryKey));
};

export const cancelSceneArtifactCacheQueries = (): Promise<void> => {
    return queryClient.cancelQueries({
        predicate: (query) => isSceneArtifactsQueryKey(query.queryKey)
    });
};

export const removeSceneArtifactsForAnalysisFromCache = (analysisId: string): void => {
    queryClient.setQueriesData<SceneArtifactsPage>(
        {
            predicate: (query) => isSceneArtifactsQueryKey(query.queryKey)
        },
        (current) => {
            if (!current) return current;
            return removeAnalysisItemsFromSceneArtifactPage(current, analysisId);
        }
    );
};

export const buildSceneArtifactsQueryOptions = sceneArtifactsQuery.buildOptions;

export const useSceneArtifactsQueries = (paramsList: ListSceneArtifactsInput[]) => {
    return useQueries({
        queries: paramsList.map((params) => ({
            ...sceneArtifactsQuery.buildOptions(params),
            staleTime: 5 * 60 * 1000,
            enabled: Boolean(params.trajectoryId),
            retry: false
        }))
    });
};

export const fetchSceneArtifactsByTeam = (
    params: Parameters<typeof sceneArtifactService.listByTeam>[0]
) => sceneArtifactService.listByTeam(params);
