import { Route } from '@pollium/readable/http/Controller';
import { IdParam, Query } from '@pollium/readable/http/params';
import { AuthenticatedController } from '@pollium/readable/auth/guards';
import { CurrentUser, Token } from '@pollium/readable/auth/params';
import sessionService from '@modules/session/services/SessionService';
import { sessionRoutes } from '@volt/contracts/modules/session/routes';
import type { LoginActivityQuery } from '@volt/contracts/modules/session/http';

export default class SessionController extends AuthenticatedController {
    @Route(sessionRoutes.getActiveSessions)
    getActiveSessions(
        @CurrentUser() userId: string,
        @Token() token: string
    ){
        return sessionService.getActiveSessions(userId, token);
    }

    @Route(sessionRoutes.getLoginActivity)
    getLoginActivity(
        @CurrentUser() userId: string,
        @Query() query: LoginActivityQuery
    ){
        return sessionService.getLoginActivity(userId, query.limit);
    }

    @Route(sessionRoutes.revokeSession)
    async revokeSession(
        @IdParam('sessionId') sessionId: string,
        @CurrentUser() userId: string
    ){
        await sessionService.revokeSession(sessionId, userId);
    }

    @Route(sessionRoutes.revokeAllSessions)
    revokeAllSessions(
        @CurrentUser() userId: string,
        @Token() token: string
    ){
        return sessionService.revokeAllSessions(userId, token);
    }
}
