import { createService, get } from '@/app/core/http/utils/create-service';

import type { SimulationCell } from '@volt/contracts/modules/simulation-cell/domain';

export interface GetSimulationCellByTrajectoryParams {
    trajectoryId: string;
    timestep?: number;
}

const endpoints = {
    getByTrajectory: get<GetSimulationCellByTrajectoryParams, SimulationCell | null>(
        '/trajectories/:trajectoryId/simulation-cell', {
            query: ({ timestep }) => timestep === undefined ? undefined : { timestep }
        }
    )
};

export default createService({
    clients: {
        default: {
            basePath: '/teams',
            useRBAC: true
        }
    }
}, endpoints);
