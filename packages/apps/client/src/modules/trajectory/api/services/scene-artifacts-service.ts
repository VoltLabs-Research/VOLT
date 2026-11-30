import { call } from '@pollium/readable-react/http/call';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';

import type { PageOf } from '@pollium/readable-contracts/http';
import type { SceneArtifact } from '@volt/contracts/modules/trajectory/domain';
import type { SceneArtifactSourceType } from '@volt/contracts/modules/trajectory/domain';

export interface RenderableExposurePayload {
    pluginId?: string;
    analysisId?: string;
    exposureId: string;
    modifierId?: string;
    name: string;
    icon?: string;
    results: string;
    canvas: boolean;
    export?: {
        exporter?: string;
        type?: string;
        options?: Record<string, unknown>;
    };
}

export interface ListSceneArtifactsInput {
    trajectoryId: string;
    sourceType?: SceneArtifactSourceType;
    analysisId?: string;
    projection?: 'raw' | 'renderable-exposures';
    timestep?: number;
    page?: number;
    limit?: number;
}

export const buildSceneArtifactQuery = (
    params: Pick<ListSceneArtifactsInput, 'analysisId' | 'projection' | 'timestep' | 'page' | 'limit' | 'sourceType'>
) => {
    return {
        ...(params.analysisId ? { analysisId: params.analysisId } : {}),
        ...(params.projection ? { projection: params.projection } : {}),
        ...(params.timestep !== undefined ? { timestep: params.timestep } : {}),
        ...(params.page ? { page: params.page } : {}),
        ...(params.limit ? { limit: params.limit } : {}),
        ...(params.sourceType ? { sourceType: params.sourceType } : {})
    };
};

// The scene artifacts the canvas works from, behind its data access.
const sceneArtifactsService = {
    listByTrajectory: ({ trajectoryId, ...params }: ListSceneArtifactsInput) => call(trajectoryRoutes.getSceneArtifacts, {
        path: { trajectoryId },
        query: buildSceneArtifactQuery(params)
    }) as Promise<PageOf<SceneArtifact | RenderableExposurePayload>>
};

export default sceneArtifactsService;
