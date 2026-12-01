import { Route, Status } from '@pollium/readable/http/Controller';
import { Body, Pagination, IdParam, Query, type Page } from '@pollium/readable/http/params';
import { Middleware } from '@pollium/readable/http/middleware';
import { AuthenticatedController } from '@pollium/readable/auth/guards';
import { CurrentUser } from '@pollium/readable/auth/params';
import { CurrentTeamRole, teamScoped } from '@modules/team/guards/team-scoped';
import { TeamArea, type TeamRole } from '@volt/contracts/modules/team/access';
import teamInvitationService, { TEAM_INVITATION_PAGE } from '@modules/team/services/TeamInvitationService';
import { teamInvitationRoutes } from '@volt/contracts/modules/team/routes';
import type {
    SendTeamInvitationInput,
    UpdateTeamInvitationInput,
    TeamInvitationListQuery,
    TeamInvitationStatusInput
} from '@volt/contracts/modules/team/http';

export default class TeamInvitationController extends AuthenticatedController {
    @Route(teamInvitationRoutes.send)
    @Status(201)
    @Middleware(teamScoped(TeamArea.TeamInvitation))
    send(
        @IdParam('teamId') teamId: string,
        @CurrentUser() userId: string,
        @CurrentTeamRole() actorRole: TeamRole,
        @Body() input: SendTeamInvitationInput
    ){
        return teamInvitationService.send(teamId, userId, actorRole, input);
    }

    @Route(teamInvitationRoutes.list)
    @Middleware(teamScoped(TeamArea.TeamInvitation))
    listByTeamId(
        @IdParam('teamId') teamId: string,
        @Pagination(TEAM_INVITATION_PAGE) page: Page,
        @Query() query: TeamInvitationListQuery
    ){
        return teamInvitationService.listByTeamId(teamId, page, query.status);
    }

    @Route(teamInvitationRoutes.remove)
    @Middleware(teamScoped(TeamArea.TeamInvitation))
    async deleteById(
        @IdParam('teamId') teamId: string,
        @IdParam('invitationId') invitationId: string
    ){
        await teamInvitationService.deleteById(teamId, invitationId);
    }

    @Route(teamInvitationRoutes.update)
    @Middleware(teamScoped(TeamArea.TeamInvitation))
    updateById(
        @IdParam('teamId') teamId: string,
        @IdParam('invitationId') invitationId: string,
        @CurrentTeamRole() actorRole: TeamRole,
        @Body() input: UpdateTeamInvitationInput
    ){
        return teamInvitationService.updateById(teamId, invitationId, actorRole, input);
    }

    @Route(teamInvitationRoutes.updateStatus)
    @Middleware(teamScoped(TeamArea.TeamInvitation))
    async updateStatus(
        @IdParam('teamId') teamId: string,
        @IdParam('invitationId') invitationId: string,
        @CurrentUser() userId: string,
        @Body() input: TeamInvitationStatusInput
    ) {
        await teamInvitationService.updateStatus(invitationId, userId, input, teamId);
    }

    @Route(teamInvitationRoutes.getByIdPublic)
    getByIdPublic(@IdParam('invitationId') invitationId: string) {
        return teamInvitationService.getByIdPublic(invitationId);
    }

    @Route(teamInvitationRoutes.updateStatusPublic)
    async updateStatusPublic(
        @IdParam('invitationId') invitationId: string,
        @CurrentUser() userId: string,
        @Body() input: TeamInvitationStatusInput
    ){
        await teamInvitationService.updateStatus(invitationId, userId, input);
    }
}
