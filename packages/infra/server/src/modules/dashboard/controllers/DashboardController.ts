import { Route } from '@pollium/readable/http/Controller';
import { IdParam, Query } from '@pollium/readable/http/params';
import { Middleware } from '@pollium/readable/http/middleware';
import { AuthenticatedController } from '@pollium/readable/auth/guards';
import { CurrentUser } from '@pollium/readable/auth/params';
import { teamMember } from '@modules/team/guards/team-scoped';
import dashboardService from '@modules/dashboard/services/DashboardService';
import { dashboardRoutes } from '@volt/contracts/modules/dashboard/routes';

@Middleware(teamMember)
export default class DashboardController extends AuthenticatedController {
    @Route(dashboardRoutes.getGlobalSearch)
    getGlobalSearch(
        @IdParam('teamId') teamId: string,
        @CurrentUser() userId: string,
        @Query('query') query?: string,
        @Query('limit') limit?: string
    ) {
        return dashboardService.getGlobalSearch({
            teamId,
            userId,
            query,
            limit: limit !== undefined ? Number(limit) : undefined
        });
    }
}
