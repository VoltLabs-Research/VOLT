import { Route, Status } from '@pollium/readable/http/Controller';
import { Body, Pagination, IdParam, Query, type Page } from '@pollium/readable/http/params';
import { Middleware } from '@pollium/readable/http/middleware';
import { AuthenticatedController } from '@pollium/readable/auth/guards';
import { CurrentPrincipal, CurrentUser } from '@pollium/readable/auth/params';
import { CurrentTeamRole, teamScoped } from '@modules/team/guards/team-scoped';
import { TeamArea, type TeamRole } from '@volt/contracts/modules/team/access';
import secretKeyService, { SECRET_KEY_PAGE } from '@modules/team/services/SecretKeyService';
import { secretKeyRoutes } from '@volt/contracts/modules/team/routes';
import type { CreateSecretKeyInput, SecretKeyUsageQuery } from '@volt/contracts/modules/team/http';
import type { Principal } from '@pollium/readable/auth/sessions';

export default class SecretKeyController extends AuthenticatedController {
    @Route(secretKeyRoutes.current)
    current(@CurrentPrincipal() principal: Principal) {
        return secretKeyService.current(principal.authType, principal.secretKeyId);
    }

    @Route(secretKeyRoutes.teamMetrics)
    @Middleware(teamScoped(TeamArea.TeamSecretKey))
    teamMetrics(
        @IdParam('teamId') teamId: string,
        @Query() query: SecretKeyUsageQuery
    ){
        return secretKeyService.teamMetrics(teamId, query.days);
    }

    @Route(secretKeyRoutes.keyUsage)
    @Middleware(teamScoped(TeamArea.TeamSecretKey))
    keyUsage(
        @IdParam('teamId') teamId: string,
        @IdParam('secretKeyId') secretKeyId: string,
        @Query() query: SecretKeyUsageQuery
    ){
        return secretKeyService.keyUsage(teamId, secretKeyId, query.days);
    }

    @Route(secretKeyRoutes.list)
    @Middleware(teamScoped(TeamArea.TeamSecretKey))
    listByTeamId(
        @IdParam('teamId') teamId: string,
        @Pagination(SECRET_KEY_PAGE) page: Page
    ){
        return secretKeyService.listByTeamId(teamId, page);
    }

    @Route(secretKeyRoutes.create)
    @Status(201)
    @Middleware(teamScoped(TeamArea.TeamSecretKey))
    create(
        @IdParam('teamId') teamId: string,
        @CurrentUser() userId: string,
        @CurrentTeamRole() actorRole: TeamRole,
        @Body() input: CreateSecretKeyInput
    ){
        return secretKeyService.create(teamId, userId, actorRole, input);
    }

    @Route(secretKeyRoutes.revokeById)
    @Middleware(teamScoped(TeamArea.TeamSecretKey))
    revokeById(
        @IdParam('teamId') teamId: string,
        @IdParam('secretKeyId') secretKeyId: string
    ){
        return secretKeyService.revokeById(teamId, secretKeyId);
    }

    @Route(secretKeyRoutes.deleteById)
    @Middleware(teamScoped(TeamArea.TeamSecretKey))
    async deleteById(
        @IdParam('teamId') teamId: string,
        @IdParam('secretKeyId') secretKeyId: string,
        @CurrentUser() userId: string
    ){
        await secretKeyService.deleteById(teamId, secretKeyId, userId);
    }
}
