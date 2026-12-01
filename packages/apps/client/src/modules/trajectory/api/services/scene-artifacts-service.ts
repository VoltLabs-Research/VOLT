import type { SceneArtifactListQuery } from '@volt/contracts/modules/trajectory/http';

export interface ListSceneArtifactsInput extends Omit<SceneArtifactListQuery, 'offset' | 'page'> {
    trajectoryId: string;
}

export const buildSceneArtifactQuery = (
    params: Pick<ListSceneArtifactsInput, 'analysisId' | 'projection' | 'timestep' | 'limit' | 'sourceType'>
) => {
    return {
        ...(params.analysisId ? { analysisId: params.analysisId } : {}),
        ...(params.projection ? { projection: params.projection } : {}),
        ...(params.timestep !== undefined ? { timestep: params.timestep } : {}),
        ...(params.limit ? { limit: params.limit } : {}),
        ...(params.sourceType ? { sourceType: params.sourceType } : {})
    };
};
