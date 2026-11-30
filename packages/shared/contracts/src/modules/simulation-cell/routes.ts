import { get } from '@pollium/readable-contracts/routing';
import type { PageOf } from '@pollium/readable-contracts/http';
import type {
    SimulationCell,
    GetSimulationCellByTrajectoryResponse
} from './domain';

export const simulationCellRoutes = {
    list: get<PageOf<SimulationCell>>('/api/teams/:teamId/simulation-cells'),
    getByTrajectory: get<GetSimulationCellByTrajectoryResponse>('/api/teams/:teamId/trajectories/:trajectoryId/simulation-cell'),
    get: get<SimulationCell>('/api/teams/:teamId/simulation-cells/:simulationCellId')
} as const;
