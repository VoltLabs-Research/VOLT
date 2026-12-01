import { Route, Status } from '@pollium/readable/http/Controller';
import { Body, Pagination, IdParam, Query, type Page } from '@pollium/readable/http/params';
import { Middleware } from '@pollium/readable/http/middleware';
import { AuthenticatedController } from '@pollium/readable/auth/guards';
import { CurrentPrincipal, CurrentUser } from '@pollium/readable/auth/params';
import { teamScoped } from '@modules/team/guards/team-scoped';
import { Resource } from '@core/constants/resources';
import secretKeyService, { SECRET_KEY_PAGE } from '@modules/team/services/SecretKeyService';
import { secretKeyRoutes } from '@volt/contracts/modules/team/routes';
import type { CreateSecretKeyInput } from '@volt/contracts/modules/team/http';
import type { Principal } from '@pollium/readable/auth/sessions';

const readDays = (days: string | undefined): number | undefined => days ? Number(days) : undefined;

export default class SecretKeyController extends AuthenticatedController {
    @Route(secretKeyRoutes.current)
    current(@CurrentPrincipal() principal: Principal) {
        return secretKeyService.current(principal.authType, principal.secretKeyId);
    }

    @Route(secretKeyRoutes.teamMetrics)
    @Middleware(teamScoped(Resource.TEAM_SECRET_KEY))
    teamMetrics(
        @IdParam('teamId') teamId: string,
        @Query('days') days?: string
    ){
        return secretKeyService.teamMetrics(teamId, readDays(days));
    }

    @Route(secretKeyRoutes.keyUsage)
    @Middleware(teamScoped(Resource.TEAM_SECRET_KEY))
    keyUsage(
        @IdParam('teamId') teamId: string,
        @IdParam('secretKeyId') secretKeyId: string,
        @Query('days') days?: string
    ){
        return secretKeyService.keyUsage(teamId, secretKeyId, readDays(days));
    }

    @Route(secretKeyRoutes.list)
    @Middleware(teamScoped(Resource.TEAM_SECRET_KEY))
    listByTeamId(
        @IdParam('teamId') teamId: string,
        @Pagination(SECRET_KEY_PAGE) page: Page
    ){
        return secretKeyService.listByTeamId(teamId, page);
    }

    @Route(secretKeyRoutes.create)
    @Status(201)
    @Middleware(teamScoped(Resource.TEAM_SECRET_KEY))
    create(
        @IdParam('teamId') teamId: string,
        @CurrentUser() userId: string,
        @Body() input: CreateSecretKeyInput
    ){
        return secretKeyService.create(teamId, userId, input);
    }

    @Route(secretKeyRoutes.revokeById)
    @Middleware(teamScoped(Resource.TEAM_SECRET_KEY))
    revokeById(
        @IdParam('teamId') teamId: string,
        @IdParam('secretKeyId') secretKeyId: string
    ){
        return secretKeyService.revokeById(teamId, secretKeyId);
    }

    @Route(secretKeyRoutes.deleteById)
    @Middleware(teamScoped(Resource.TEAM_SECRET_KEY))
    async deleteById(
        @IdParam('teamId') teamId: string,
        @IdParam('secretKeyId') secretKeyId: string,
        @CurrentUser() userId: string
    ){
        await secretKeyService.deleteById(teamId, secretKeyId, userId);
    }
}
