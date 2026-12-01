import { Exporter } from '@volt/contracts/modules/plugin/enums';
import { timestepScopedSceneSignature } from '@/modules/canvas/utils/scene-identity';
import type { MaybeScene } from '@/modules/canvas/utils/scene-identity';
import type { SceneObjectType } from '@/modules/fractal/contracts/scene';

export interface SceneKeyConfig {
    source: string;
    sceneType: string;
    analysisId?: string;
    exposureId?: string;
}

// The key the simulation cell's look is kept under, beside the scenes'.
export const SIMULATION_CELL_SCENE_KEY = 'simulation-cell';

// The key a scene's overrides, drag offset, merge group and load state are kept under. Two color
// codings or filters shown together get keys of their own, as isSameScene tells them apart.
export const getSceneKey = (sceneConfig: SceneKeyConfig) => {
    if (sceneConfig.source === 'plugin') {
        return `plugin-${sceneConfig.analysisId}-${sceneConfig.exposureId}`;
    }
    if (sceneConfig.source === 'color-coding' || sceneConfig.source === 'particle-filter') {
        return `${sceneConfig.source}-${timestepScopedSceneSignature(sceneConfig as MaybeScene)}`;
    }
    return `${sceneConfig.source}-${sceneConfig.sceneType}`;
};

export const DEFAULT_SCENE: SceneObjectType = {
    sceneType: 'trajectory',
    source: 'default'
};

const isChartScene = (scene: SceneObjectType) => {
    if (scene?.source !== 'plugin') return false;

    return scene.sceneRenderMetadata?.exportType === 'chart-png';
};

export const isMeshScene = (scene: SceneObjectType | null | undefined): boolean => {
    if (scene?.source !== 'plugin') return false;

    return scene.sceneRenderMetadata?.exporter === Exporter.MESH;
};

export const isLineScene = (scene: SceneObjectType | null | undefined): boolean => {
    if (scene?.source !== 'plugin') return false;

    return scene.sceneRenderMetadata?.exporter === Exporter.LINE;
};

export const getRenderableScenes = (scenes: SceneObjectType[], forceDefaultScene: boolean) => {
    if (forceDefaultScene) return [DEFAULT_SCENE];
    return scenes.filter((scene) => !isChartScene(scene));
};
