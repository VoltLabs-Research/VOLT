import { preloadFractalSceneAsset } from '@/modules/fractal/services/preload-scene-asset';
import { useCanvasAccessStore } from '@/modules/canvas/api/access/use-canvas-access-store';
import { useTeamStore } from '@/modules/team/store/team/use-team-store';
import { isAbortError, reportError } from '@/shared/errors/core/report-error';
import { getRenderableScenes } from '@/modules/fractal/utils/scene-utils';
import { isTimestepScopedScene } from '@/modules/canvas/utils/scene-identity';

import type { EditorStore } from './types';
import type { TimestepStore } from '@/modules/fractal/contracts/editor/scene-types';
import type { SceneObjectType } from '@/modules/fractal/contracts/scene';
import type { StateCreator } from 'zustand';

const getAnalysisIdFromScene = (scene: SceneObjectType): string => {
    if ('analysisId' in scene && scene.analysisId) {
        return scene.analysisId;
    }
    return 'default';
};

export const createTimestepSlice: StateCreator<EditorStore, [], [], TimestepStore> = (_set, get) => ({
    // Caches each of `timesteps` for every scene the viewer shows, the frames playback is about to play.
    loadModels: async ({ trajectoryId, timesteps, onProgress, signal }) => {
        if (!timesteps.length) {
            return {};
        }

        const teamId = useTeamStore.getState().selectedTeamId;
        // A color coding or particle filter belongs to one timestep and leaves when the frame changes.
        const scenes = getRenderableScenes(get().activeScenes, false)
            .filter((scene) => !isTimestepScopedScene(scene));

        if (!teamId || !scenes.length) {
            return {};
        }

        const total = timesteps.length;

        if (signal?.aborted) {
            return {};
        }

        let loadedCount = 0;
        let failedCount = 0;

        const preloadScene = (scene: SceneObjectType, timestep: number) => preloadFractalSceneAsset({
            teamId,
            trajectoryId,
            currentTimestep: timestep,
            analysisId: getAnalysisIdFromScene(scene),
            activeScene: scene,
            mode: useCanvasAccessStore.getState().mode
        }, { signal });

        const promises = timesteps.map(async (timestep: number) => {
            if (signal?.aborted) {
                return;
            }

            let failed = false;
            try {
                await Promise.all(scenes.map((scene) => preloadScene(scene, timestep)));
            } catch (error) {
                if (isAbortError(error)) return;
                failed = true;
                failedCount++;
            }

            if (signal?.aborted) return;

            loadedCount++;
            onProgress?.({ loaded: loadedCount, total, timestep, failed });
        });

        await Promise.all(promises);

        if (failedCount > 0 && !signal?.aborted) {
            reportError(
                new Error(`${failedCount} of ${total} frames could not be preloaded.`),
                { fallbackTitle: 'Some frames could not be preloaded' }
            );
        }

        return {};
    }
});
