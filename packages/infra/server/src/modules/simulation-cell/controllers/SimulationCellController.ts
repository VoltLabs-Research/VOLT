import { Route } from '@pollium/readable/http/Controller';
import { Pagination, IdParam, Query, type Page } from '@pollium/readable/http/params';
import { Middleware } from '@pollium/readable/http/middleware';
import { AuthenticatedController } from '@pollium/readable/auth/guards';
import { teamScoped } from '@modules/team/guards/team-scoped';
import { trajectoryOfTeam } from '@modules/trajectory/guards/trajectory-of-team';
import { TeamArea } from '@volt/contracts/modules/team/access';
import simulationCellService, { SIMULATION_CELL_PAGE } from '@modules/simulation-cell/services/SimulationCellService';
import { simulationCellRoutes } from '@volt/contracts/modules/simulation-cell/routes';
import type { SimulationCellFrameQuery } from '@volt/contracts/modules/simulation-cell/http';

@Middleware(teamScoped(TeamArea.SimulationCell), trajectoryOfTeam)
export default class SimulationCellController extends AuthenticatedController {
    @Route(simulationCellRoutes.list)
    list(
        @IdParam('teamId') teamId: string,
        @Pagination(SIMULATION_CELL_PAGE) page: Page,
        @Query('trajectoryId') trajectoryId?: string,
        @Query('timestep') timestep?: string
    ){
        return simulationCellService.list({
            teamId,
            trajectoryId,
            timestep
        }, page);
    }

    @Route(simulationCellRoutes.getByTrajectory)
    getByTrajectory(
        @IdParam('teamId') teamId: string,
        @IdParam('trajectoryId') trajectoryId: string,
        @Query() query: SimulationCellFrameQuery
    ) {
        return simulationCellService.getByTrajectory({
            teamId,
            trajectoryId,
            timestep: query.timestep
        });
    }

    @Route(simulationCellRoutes.get)
    getById(
        @IdParam('teamId') teamId: string,
        @IdParam('simulationCellId') simulationCellId: string
    ) {
        return simulationCellService.getById(teamId, simulationCellId);
    }
}
