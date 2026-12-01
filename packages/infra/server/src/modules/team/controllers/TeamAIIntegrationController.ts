import { Route, Status } from '@pollium/readable/http/Controller';
import { Body, IdParam, Param } from '@pollium/readable/http/params';
import { Middleware } from '@pollium/readable/http/middleware';
import { AuthenticatedController } from '@pollium/readable/auth/guards';
import { CurrentUser } from '@pollium/readable/auth/params';
import { teamScoped } from '@modules/team/guards/team-scoped';
import { TeamArea } from '@volt/contracts/modules/team/access';
import teamAIIntegrationService from '@modules/team/services/TeamAIIntegrationService';
import { teamAIIntegrationRoutes } from '@volt/contracts/modules/team/routes';
import type { TeamAIIntegrationMutationInput } from '@volt/contracts/modules/team/http';

@Middleware(teamScoped(TeamArea.Team))
export default class TeamAIIntegrationController extends AuthenticatedController {
    @Route(teamAIIntegrationRoutes.listModels)
    listModels(@IdParam('teamId') teamId: string) {
        return teamAIIntegrationService.listModels(teamId);
    }

    @Route(teamAIIntegrationRoutes.list)
    listByTeamId(@IdParam('teamId') teamId: string) {
        return teamAIIntegrationService.listByTeamId(teamId);
    }

    @Route(teamAIIntegrationRoutes.createByProvider)
    @Status(201)
    createByProvider(
        @IdParam('teamId') teamId: string,
        @Param('provider') provider: string,
        @CurrentUser() userId: string,
        @Body() input: TeamAIIntegrationMutationInput
    ){
        return teamAIIntegrationService.createByProvider(teamId, userId, provider, input);
    }

    @Route(teamAIIntegrationRoutes.updateByProvider)
    updateByProvider(
        @IdParam('teamId') teamId: string,
        @Param('provider') provider: string,
        @Body() input: TeamAIIntegrationMutationInput
    ){
        return teamAIIntegrationService.updateByProvider(teamId, provider, input);
    }

    @Route(teamAIIntegrationRoutes.deleteByProvider)
    async deleteByProvider(
        @IdParam('teamId') teamId: string,
        @Param('provider') provider: string
    ){
        await teamAIIntegrationService.deleteByProvider(teamId, provider);
    }
}
