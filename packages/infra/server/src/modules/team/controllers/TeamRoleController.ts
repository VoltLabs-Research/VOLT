import { Route, Status } from '@pollium/readable/http/Controller';
import { Body, Pagination, IdParam, type Page } from '@pollium/readable/http/params';
import { Middleware } from '@pollium/readable/http/middleware';
import { AuthenticatedController } from '@pollium/readable/auth/guards';
import { CurrentUser } from '@pollium/readable/auth/params';
import { teamScoped } from '@modules/team/guards/team-scoped';
import { Resource } from '@core/constants/resources';
import teamRoleService, { TEAM_ROLE_PAGE } from '@modules/team/services/TeamRoleService';
import { teamRoleRoutes } from '@volt/contracts/modules/team/routes';
import type { CreateTeamRoleInput, UpdateTeamRoleInput } from '@volt/contracts/modules/team/http';

@Middleware(teamScoped(Resource.TEAM_ROLE))
export default class TeamRoleController extends AuthenticatedController {
    @Route(teamRoleRoutes.list)
    listByTeamId(
        @IdParam('teamId') teamId: string,
        @Pagination(TEAM_ROLE_PAGE) page: Page
    ){
        return teamRoleService.listByTeamId(teamId, page);
    }

    @Route(teamRoleRoutes.create)
    @Status(201)
    create(
        @IdParam('teamId') teamId: string,
        @CurrentUser() userId: string,
        @Body() input: CreateTeamRoleInput
    ){
        return teamRoleService.create(teamId, userId, input);
    }

    @Route(teamRoleRoutes.remove)
    async deleteById(
        @IdParam('teamId') teamId: string,
        @IdParam('roleId') roleId: string,
        @CurrentUser() userId: string
    ){
        await teamRoleService.deleteById(teamId, roleId, userId);
    }

    @Route(teamRoleRoutes.get)
    getById(
        @IdParam('teamId') teamId: string,
        @IdParam('roleId') roleId: string
    ) {
        return teamRoleService.getById(teamId, roleId);
    }

    @Route(teamRoleRoutes.update)
    updateById(
        @IdParam('teamId') teamId: string,
        @IdParam('roleId') roleId: string,
        @Body() input: UpdateTeamRoleInput
    ){
        return teamRoleService.updateById(teamId, roleId, input);
    }
}
