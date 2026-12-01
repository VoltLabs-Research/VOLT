import { Route, Status } from '@pollium/readable/http/Controller';
import { Body, IdParam, Param } from '@pollium/readable/http/params';
import { Middleware } from '@pollium/readable/http/middleware';
import { AuthenticatedController } from '@pollium/readable/auth/guards';
import { CurrentUser } from '@pollium/readable/auth/params';
import { CurrentTeamRole, teamMember, teamScoped } from '@modules/team/guards/team-scoped';
import { TeamArea, type TeamRole } from '@volt/contracts/modules/team/access';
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
    @Middleware(teamScoped(TeamArea.Team))
    getById(@IdParam('teamId') teamId: string) {
        return teamService.getById(teamId);
    }

    @Route(teamRoutes.updateById)
    @Middleware(teamScoped(TeamArea.Team))
    updateById(
        @IdParam('teamId') teamId: string,
        @Body() input: UpdateTeamInput
    ){
        return teamService.updateById(teamId, input);
    }

    @Route(teamRoutes.remove)
    @Middleware(teamScoped(TeamArea.Team))
    async deleteById(
        @IdParam('teamId') teamId: string,
        @CurrentUser() userId: string
    ){
        await teamService.deleteById(teamId, userId);
    }

    @Route(teamRoutes.setDefaultForNewUsers)
    @Middleware(teamScoped(TeamArea.Team))
    setDefaultForNewUsers(
        @IdParam('teamId') teamId: string,
        @Body() input: SetDefaultTeamInput
    ){
        return teamService.setDefaultForNewUsers(teamId, input.enabled);
    }

    @Route(teamRoutes.checkInvitePermission)
    @Middleware(teamMember)
    checkInvitePermission(
        @IdParam('teamId') teamId: string,
        @CurrentUser() userId: string
    ){
        return teamService.checkInvitePermission(teamId, userId);
    }

    @Route(teamRoutes.generateInviteCode)
    @Middleware(teamScoped(TeamArea.TeamInvitation))
    generateInviteCode(
        @IdParam('teamId') teamId: string,
        @CurrentUser() userId: string
    ){
        return teamService.generateInviteCode(teamId, userId);
    }

    @Route(teamRoutes.deleteInviteCode)
    @Middleware(teamScoped(TeamArea.TeamInvitation))
    async deleteInviteCode(
        @IdParam('teamId') teamId: string,
        @CurrentUser() userId: string
    ){
        await teamService.deleteInviteCode(teamId, userId);
    }

    // The caller's own role: a member's, or a secret key's, which may be below its creator's.
    @Route(teamRoutes.getMyRole)
    @Middleware(teamMember)
    getMyRole(@CurrentTeamRole() role: TeamRole) {
        return { role };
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
