import BaseController, { Route } from '@pollium/readable/http/Controller';
import { Query, Reply, Req } from '@pollium/readable/http/params';
import { RedirectResponse } from '@pollium/readable/http/responses';
import { OAuthProvider } from '@modules/auth/contracts/user';
import oauthService, { clearOAuthStateCookie } from '@modules/auth/services/oauth/OAuthService';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { OAuthErrors } from '@volt/contracts/modules/auth/errors';

interface OAuthCallbackQuery {
    code?: string;
    state?: string;
    error?: string;
}

const appendQueryParameter = (url: string, key: string, value: string): string => {
    const hashIndex = url.indexOf('#');
    const baseUrl = hashIndex >= 0 ? url.slice(0, hashIndex) : url;
    const hash = hashIndex >= 0 ? url.slice(hashIndex) : '';
    const separator = baseUrl.includes('?') ? '&' : '?';

    return `${baseUrl}${separator}${encodeURIComponent(key)}=${encodeURIComponent(value)}${hash}`;
};

const failureRedirect = (code: string): RedirectResponse => {
    const frontendUrl = process.env.OAUTH_FAILURE_REDIRECT || 'http://localhost:3000/auth/sign-in';

    return new RedirectResponse(['error', 'code', 'message'].reduce(
        (url, key) => appendQueryParameter(url, key, code),
        frontendUrl
    ));
};

const successRedirect = (token: string): RedirectResponse => {
    const frontendUrl = process.env.OAUTH_SUCCESS_REDIRECT || 'http://localhost:3000/auth/oauth/success';

    return new RedirectResponse(appendQueryParameter(frontendUrl, 'token', token));
};

const loginRoute = (provider: OAuthProvider) => ({
    method: 'GET',
    path: `/api/auth/${provider}`
} as const);

const callbackRoute = (provider: OAuthProvider) => ({
    method: 'GET',
    path: `/api/auth/${provider}/callback`
} as const);

// The browser leaves for the provider and comes back with a code; VOLT signs the account in and hands
// the app its token on the success redirect. The cookie and the redirects are the whole answer, so the
// handlers write the cookie on the reply.
export default class OAuthController extends BaseController {
    #start(provider: OAuthProvider, req: FastifyRequest, reply: FastifyReply): RedirectResponse {
        if (!oauthService.isConfigured(provider)) return failureRedirect(OAuthErrors.StrategyFailed().message);

        const { url, setCookie } = oauthService.start(provider, req);
        reply.header('set-cookie', setCookie);

        return new RedirectResponse(url);
    }

    async #finish(provider: OAuthProvider, query: OAuthCallbackQuery, req: FastifyRequest, reply: FastifyReply): Promise<RedirectResponse> {
        const outcome = await oauthService.complete(provider, query, req);
        reply.header('set-cookie', clearOAuthStateCookie(req));

        return 'token' in outcome ? successRedirect(outcome.token) : failureRedirect(outcome.errorCode);
    }

    @Route(loginRoute(OAuthProvider.GitHub))
    gitHub(@Req() req: FastifyRequest, @Reply() reply: FastifyReply) {
        return this.#start(OAuthProvider.GitHub, req, reply);
    }

    @Route(callbackRoute(OAuthProvider.GitHub))
    gitHubCallback(@Query() query: OAuthCallbackQuery, @Req() req: FastifyRequest, @Reply() reply: FastifyReply) {
        return this.#finish(OAuthProvider.GitHub, query, req, reply);
    }

    @Route(loginRoute(OAuthProvider.Google))
    google(@Req() req: FastifyRequest, @Reply() reply: FastifyReply) {
        return this.#start(OAuthProvider.Google, req, reply);
    }

    @Route(callbackRoute(OAuthProvider.Google))
    googleCallback(@Query() query: OAuthCallbackQuery, @Req() req: FastifyRequest, @Reply() reply: FastifyReply) {
        return this.#finish(OAuthProvider.Google, query, req, reply);
    }

    @Route(loginRoute(OAuthProvider.Microsoft))
    microsoft(@Req() req: FastifyRequest, @Reply() reply: FastifyReply) {
        return this.#start(OAuthProvider.Microsoft, req, reply);
    }

    @Route(callbackRoute(OAuthProvider.Microsoft))
    microsoftCallback(@Query() query: OAuthCallbackQuery, @Req() req: FastifyRequest, @Reply() reply: FastifyReply) {
        return this.#finish(OAuthProvider.Microsoft, query, req, reply);
    }
}
