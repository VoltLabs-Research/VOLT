import { Route, Status } from '@pollium/readable/http/Controller';
import { Body, IdParam, Param } from '@pollium/readable/http/params';
import { Middleware } from '@pollium/readable/http/middleware';
import { AuthenticatedController } from '@pollium/readable/auth/guards';
import { CurrentUser } from '@pollium/readable/auth/params';
import { teamMember, teamScoped } from '@modules/team/guards/team-scoped';
import { Resource } from '@core/constants/resources';
import teamService from '@modules/team/services/TeamService';
import { teamRoutes } from '@volt/contracts/modules/team/routes';
import type {
    CreateTeamInput,
    UpdateTeamInput,
    SetDefaultTeamInput
} from '@volt/contracts/modules/team/http';

export default class TeamController extends AuthenticatedController {
    @Route(teamRoutes.previewJoinByCode)
    previewJoinByCode(
        @CurrentUser() userId: string,
        @Param('code') code: string
    ){
        return teamService.previewJoinByCode(userId, code);
    }

    @Route(teamRoutes.joinByCode)
    joinByCode(
        @CurrentUser() userId: string,
        @Param('code') code: string
    ){
        return teamService.joinByCode(userId, code);
    }

    @Route(teamRoutes.listUserTeams)
    listUserTeams(@CurrentUser() userId: string) {
        return teamService.listUserTeams(userId);
    }

    @Route(teamRoutes.create)
    @Status(201)
    create(
        @CurrentUser() userId: string,
        @Body() input: CreateTeamInput
    ){
        return teamService.create(userId, input);
    }

    @Route(teamRoutes.getById)
    @Middleware(teamScoped(Resource.TEAM))
    getById(@IdParam('teamId') teamId: string) {
        return teamService.getById(teamId);
    }

    @Route(teamRoutes.updateById)
    @Middleware(teamScoped(Resource.TEAM))
    updateById(
        @IdParam('teamId') teamId: string,
        @Body() input: UpdateTeamInput
    ){
        return teamService.updateById(teamId, input);
    }

    @Route(teamRoutes.remove)
    @Middleware(teamScoped(Resource.TEAM))
    async deleteById(
        @IdParam('teamId') teamId: string,
        @CurrentUser() userId: string
    ){
        await teamService.deleteById(teamId, userId);
    }

    @Route(teamRoutes.setDefaultForNewUsers)
    @Middleware(teamScoped(Resource.TEAM))
    setDefaultForNewUsers(
        @IdParam('teamId') teamId: string,
        @Body() input: SetDefaultTeamInput
    ){
        return teamService.setDefaultForNewUsers(teamId, input.enabled);
    }

    @Route(teamRoutes.checkInvitePermission)
    @Middleware(teamScoped(Resource.TEAM))
    checkInvitePermission(
        @IdParam('teamId') teamId: string,
        @CurrentUser() userId: string
    ){
        return teamService.checkInvitePermission(teamId, userId);
    }

    @Route(teamRoutes.generateInviteCode)
    @Middleware(teamScoped(Resource.TEAM))
    generateInviteCode(
        @IdParam('teamId') teamId: string,
        @CurrentUser() userId: string
    ){
        return teamService.generateInviteCode(teamId, userId);
    }

    @Route(teamRoutes.deleteInviteCode)
    @Middleware(teamScoped(Resource.TEAM))
    async deleteInviteCode(
        @IdParam('teamId') teamId: string,
        @CurrentUser() userId: string
    ){
        await teamService.deleteInviteCode(teamId, userId);
    }

    @Route(teamRoutes.getMyPermissions)
    @Middleware(teamMember)
    getMyPermissions(
        @IdParam('teamId') teamId: string,
        @CurrentUser() userId: string
    ){
        return teamService.getMyPermissions(teamId, userId);
    }

    @Route(teamRoutes.leave)
    @Middleware(teamMember)
    async leave(
        @IdParam('teamId') teamId: string,
        @CurrentUser() userId: string
    ){
        await teamService.leave(teamId, userId);
    }
}
