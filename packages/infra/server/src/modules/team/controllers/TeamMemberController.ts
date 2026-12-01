import { Route } from '@pollium/readable/http/Controller';
import { Body, Pagination, IdParam, type Page } from '@pollium/readable/http/params';
import { Middleware } from '@pollium/readable/http/middleware';
import { AuthenticatedController } from '@pollium/readable/auth/guards';
import { CurrentTeamRole, teamScoped } from '@modules/team/guards/team-scoped';
import { TeamArea, type TeamRole } from '@volt/contracts/modules/team/access';
import teamMemberService, { TEAM_MEMBER_PAGE } from '@modules/team/services/TeamMemberService';
import { teamMemberRoutes } from '@volt/contracts/modules/team/routes';
import type { UpdateTeamMemberInput } from '@volt/contracts/modules/team/http';

@Middleware(teamScoped(TeamArea.TeamMember))
export default class TeamMemberController extends AuthenticatedController {
    @Route(teamMemberRoutes.list)
    listByTeamId(
        @IdParam('teamId') teamId: string,
        @Pagination(TEAM_MEMBER_PAGE) page: Page
    ){
        return teamMemberService.listByTeamId(teamId, page);
    }

    @Route(teamMemberRoutes.get)
    getById(
        @IdParam('teamId') teamId: string,
        @IdParam('teamMemberId') teamMemberId: string
    ) {
        return teamMemberService.getById(teamId, teamMemberId);
    }

    @Route(teamMemberRoutes.update)
    updateById(
        @IdParam('teamId') teamId: string,
        @IdParam('teamMemberId') teamMemberId: string,
        @CurrentTeamRole() actorRole: TeamRole,
        @Body() input: UpdateTeamMemberInput
    ){
        return teamMemberService.updateById(teamId, teamMemberId, actorRole, input);
    }

    @Route(teamMemberRoutes.remove)
    async deleteById(
        @IdParam('teamId') teamId: string,
        @IdParam('teamMemberId') teamMemberId: string,
        @CurrentTeamRole() actorRole: TeamRole
    ){
        await teamMemberService.deleteById(teamId, teamMemberId, actorRole);
    }
}
