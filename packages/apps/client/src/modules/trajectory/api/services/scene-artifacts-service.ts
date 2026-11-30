import type { SceneArtifactSourceType } from '@volt/contracts/modules/trajectory/domain';

export interface ListSceneArtifactsInput {
    trajectoryId: string;
    sourceType?: SceneArtifactSourceType;
    analysisId?: string;
    projection?: 'raw' | 'renderable-exposures';
    timestep?: number;
    limit?: number;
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
