import { get } from '@pollium/readable-contracts/routing';
import type { PageOf } from '@pollium/readable-contracts/http';
import type {
    SimulationCell,
    GetSimulationCellByTrajectoryResponse
} from './domain';
import type { SimulationCellFrameQuery } from './http';

export const simulationCellRoutes = {
    list: get<PageOf<SimulationCell>>('/api/teams/:teamId/simulation-cells'),
    getByTrajectory: get<GetSimulationCellByTrajectoryResponse, SimulationCellFrameQuery>('/api/teams/:teamId/trajectories/:trajectoryId/simulation-cell'),
    get: get<SimulationCell>('/api/teams/:teamId/simulation-cells/:simulationCellId')
} as const;
