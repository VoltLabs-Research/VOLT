import { useEditorStore } from '@/modules/canvas/store/editor';
import { isSameScene } from '@/modules/canvas/utils/scene-identity';
import type { ColorCodingStageConfig, PipelineStage } from '@/modules/canvas/store/canvas-pipeline';
import type { SceneObjectType } from '@/modules/fractal/contracts/scene';

// What a color coding stage put on screen follows the stage: turned off or deleted, the model it
// baked leaves the viewer; turned back on at the timestep it was baked for, it returns.
const appliedSceneOf = (stage: PipelineStage) => (
    stage.type === 'color-coding' ? (stage.config as ColorCodingStageConfig).appliedScene : undefined
);

const hideScenes = (scenes: SceneObjectType[]): void => {
    if (scenes.length === 0) return;
    useEditorStore.getState().removeScenes((scene) => scenes.some((candidate) => isSameScene(candidate, scene)));
};

export const hideStageScenes = (stages: PipelineStage[]): void => {
    hideScenes(stages.flatMap((stage) => {
        const applied = appliedSceneOf(stage);
        return applied ? [applied.scene] : [];
    }));
};

export const hideAppliedScene = (config: ColorCodingStageConfig | undefined): void => {
    hideScenes(config?.appliedScene ? [config.appliedScene.scene] : []);
};

export const showStageScene = (stage: PipelineStage): void => {
    const applied = appliedSceneOf(stage);
    const { currentTimestep, addScene } = useEditorStore.getState();
    if (applied && applied.timestep === currentTimestep) {
        addScene(applied.scene);
    }
};
