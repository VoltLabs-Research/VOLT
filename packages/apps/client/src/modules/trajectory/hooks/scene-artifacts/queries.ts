import { canvasRoute } from '@/modules/canvas/api/access/use-canvas-access-store';
import useCanvasRoute from '@/modules/trajectory/hooks/canvas-access/use-canvas-route';
import { updateData } from '@pollium/readable-react/query/data';
import { invalidate } from '@pollium/readable-react/query/useMutation';
import { useQueries } from '@pollium/readable-react/query/useQueries';
import { useQuery } from '@pollium/readable-react/query/useQuery';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import { useRef } from 'react';
import { buildSceneArtifactQuery } from '../../api/services/scene-artifacts-service';

import type { PageOf } from '@pollium/readable-contracts/http';
import type { Rollback } from '@pollium/readable-react/query/data';
import type { Pending } from '@pollium/readable-react/query/useQuery';
import type { RenderableSceneExposure, SceneArtifact } from '@volt/contracts/modules/trajectory/domain';
import type { ListSceneArtifactsInput } from '../../api/services/scene-artifacts-service';

export type SceneArtifactsPage = PageOf<SceneArtifact | RenderableSceneExposure>;

// A plugin's exposures do not change once its analysis has written them; a socket frame says when.
const SCENE_ARTIFACTS_STALE_MS = 5 * 60 * 1000;

const targetOf = ({ trajectoryId, ...params }: ListSceneArtifactsInput) => (
    trajectoryId ? { path: { trajectoryId }, query: buildSceneArtifactQuery(params) } : null
);

/** One list of a trajectory's scene artifacts, from the canvas's route; waits while `params` is pending. */
export const useSceneArtifacts = (params: ListSceneArtifactsInput | Pending) => {
    const endpoint = useCanvasRoute(trajectoryRoutes.getSceneArtifacts, trajectoryRoutes.canvasSceneArtifacts);
    return useQuery(endpoint, params ? targetOf(params) : null, { staleMs: SCENE_ARTIFACTS_STALE_MS });
};

type SceneArtifactsQuery = ReturnType<typeof useSceneArtifacts>;

const sameQuery = (a: SceneArtifactsQuery, b: SceneArtifactsQuery) => (
    a.data === b.data && a.error === b.error && a.loading === b.loading && a.fetching === b.fetching
);

/** One list per entry, for a set of analyses that changes length. */
export const useSceneArtifactsQueries = (paramsList: ListSceneArtifactsInput[]) => {
    const endpoint = useCanvasRoute(trajectoryRoutes.getSceneArtifacts, trajectoryRoutes.canvasSceneArtifacts);
    const results = useQueries(endpoint, paramsList.map(targetOf), { staleMs: SCENE_ARTIFACTS_STALE_MS });
    // useQueries answers a new array on every render; the last one stays while every list in it shows the
    // same, so what the canvas derives from it is not rebuilt on every render (playback renders each frame).
    const lastRef = useRef(results);
    const last = lastRef.current;
    if (last.length !== results.length || results.some((result, index) => !sameQuery(result, last[index]))) {
        lastRef.current = results;
    }
    return lastRef.current;
};

/** Asks again for every scene artifact list the canvas has read. */
export const invalidateSceneArtifacts = (): Promise<void> => {
    return invalidate(canvasRoute(trajectoryRoutes.getSceneArtifacts, trajectoryRoutes.canvasSceneArtifacts));
};

const analysisIdOf = (item: SceneArtifact | RenderableSceneExposure): string | undefined => {
    return 'exposureId' in item ? item.analysisId : (item.analysis ?? undefined);
};

/** Takes an analysis's artifacts out of every loaded list, and answers how to put them back. */
export const removeSceneArtifactsForAnalysisFromCache = (analysisId: string): Rollback => {
    const removeFrom = (page: SceneArtifactsPage): SceneArtifactsPage | undefined => {
        const items = page.items.filter((item) => analysisIdOf(item) !== analysisId);
        const removed = page.items.length - items.length;
        if (removed === 0) return undefined;
        return { ...page, items, meta: { ...page.meta, total: Math.max(0, page.meta.total - removed) } };
    };
    const rollbacks = [
        updateData(trajectoryRoutes.getSceneArtifacts, removeFrom),
        updateData(trajectoryRoutes.canvasSceneArtifacts, removeFrom)
    ];
    return () => rollbacks.forEach((rollback) => rollback());
};
