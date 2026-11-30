import canvasService from '@/modules/canvas/api/services/canvas-service';
import { buildKeys } from '@/shared/query/query-keys';
import { createQuery } from '@/shared/query/create-query';
import type {
    GetPublicCanvasBootstrapInput,
    GetPublicCanvasBootstrapOutput
} from '@/modules/canvas/api/services/canvas-service';
import type { Trajectory } from '@volt/contracts/modules/trajectory/domain';

export const CANVAS_QUERY_KEYS = buildKeys<{
    bootstrap: GetPublicCanvasBootstrapInput;
    trajectory: { trajectoryId: string };
}>('canvas');

export const useCanvasBootstrapQuery = createQuery<GetPublicCanvasBootstrapInput, GetPublicCanvasBootstrapOutput>(
    CANVAS_QUERY_KEYS.bootstrap,
    (params) => canvasService.getBootstrap(params)
);

export const useCanvasTrajectoryQuery = createQuery<{ trajectoryId: string }, Trajectory>(
    CANVAS_QUERY_KEYS.trajectory,
    (params) => canvasService.getTrajectory(params)
);

