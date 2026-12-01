import BaseController, { Route } from '@pollium/readable/http/Controller';
import { Pagination, IdParam, Query, type Page } from '@pollium/readable/http/params';
import trajectoryCatalogService, { TRAJECTORY_PAGE } from '@modules/trajectory/services/trajectory/TrajectoryCatalogService';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';

// A team's public trajectories, for anyone.
export default class DiscoverController extends BaseController {
    @Route(trajectoryRoutes.discoverListPublicTrajectories)
    discoverListPublicTeamTrajectories(
        @IdParam('teamId') teamId: string,
        @Pagination(TRAJECTORY_PAGE) page: Page,
        @Query('search') search?: string
    ){
        return trajectoryCatalogService.listPublicByTeamId({
            teamId,
            search
        }, page);
    }
}
