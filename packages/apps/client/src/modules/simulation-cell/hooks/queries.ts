import { buildKeys } from '@/shared/query/query-keys';
import { createQuery } from '@/shared/query/create-query';
import { currentCanvasDataAccess, currentAccessKey } from '@/modules/canvas/api/access/use-canvas-access-store';
import type { GetSimulationCellByTrajectoryParams } from '../api/service';

const KEYS = buildKeys<{
    byTrajectory: GetSimulationCellByTrajectoryParams;
}>('simulation-cells');

export const simulationCellByTrajectoryQuery = createQuery(
    (params: GetSimulationCellByTrajectoryParams) => currentAccessKey(KEYS.byTrajectory(params)),
    (params: GetSimulationCellByTrajectoryParams) => currentCanvasDataAccess().getSimulationCell(params)
);
