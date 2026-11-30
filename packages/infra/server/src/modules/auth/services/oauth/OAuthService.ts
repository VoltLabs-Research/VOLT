import crypto from 'node:crypto';
import { parseCookie, stringifySetCookie } from 'cookie';
import authService from '@modules/auth/services/AuthService';
import { OAUTH_PROVIDERS, type OAuthProviderConfig } from '@modules/auth/services/oauth/providers';
import type { OAuthProvider } from '@modules/auth/contracts/user';
import logger from '@shared/logger';
import type { FastifyRequest } from 'fastify';
import { OAuthErrors } from '@volt/contracts/modules/auth/errors';
import { RuntimeError } from '@pollium/readable/app/errors';

// The state a sign-in started with rides in a cookie only this browser holds, so a callback someone
// else started (a login CSRF) is refused.
const STATE_COOKIE = 'voltOAuthState';
const STATE_COOKIE_PATH = '/api/auth';
const STATE_TTL_SECONDS = 600;

interface OAuthCallbackQuery {
    code?: string;
    state?: string;
    error?: string;
}

interface OAuthTokenAnswer {
    access_token?: string;
    error?: string;
}

export interface OAuthStart {
    url: string;
    setCookie: string;
}

export type OAuthOutcome = { token: string } | { errorCode: string };

const isSecure = (req: FastifyRequest): boolean => {
    if (req.protocol === 'https') return true;

    const forwarded = req.headers['x-forwarded-proto'];
    const proto = Array.isArray(forwarded) ? forwarded[0] : forwarded;
    return proto?.split(',')[0]?.trim().toLowerCase() === 'https';
};

const stateCookie = (req: FastifyRequest, value: string, maxAge: number): string => stringifySetCookie(STATE_COOKIE, value, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecure(req),
    path: STATE_COOKIE_PATH,
    maxAge
});

export const clearOAuthStateCookie = (req: FastifyRequest): string => stateCookie(req, '', 0);

const clientOf = (config: OAuthProviderConfig) => ({
    id: process.env[`${config.envPrefix}_CLIENT_ID`],
    secret: process.env[`${config.envPrefix}_CLIENT_SECRET`],
    callbackUrl: process.env[`${config.envPrefix}_CALLBACK_URL`]
});

// A relative *_CALLBACK_URL is read against the origin the request came to, as passport did.
const redirectUri = (req: FastifyRequest, callbackUrl: string | undefined, provider: OAuthProvider): string =>
    new URL(callbackUrl || `/api/auth/${provider}/callback`, `${req.protocol}://${req.host}`).toString();

const exchangeCode = async (config: OAuthProviderConfig, code: string, redirect: string): Promise<string> => {
    const client = clientOf(config);
    const response = await fetch(config.tokenUrl, {
        method: 'POST',
        headers: {
            accept: 'application/json',
            'content-type': 'application/x-www-form-urlencoded'
        },
        body: new URLSearchParams({
            grant_type: 'authorization_code',
            code,
            redirect_uri: redirect,
            client_id: client.id ?? '',
            client_secret: client.secret ?? ''
        })
    });
    const answer = await response.json() as OAuthTokenAnswer;
    if (!response.ok || !answer.access_token) throw new Error(`token exchange failed: ${answer.error ?? response.status}`);

    return answer.access_token;
};

class OAuthService {
    isConfigured(provider: OAuthProvider): boolean {
        return Boolean(clientOf(OAUTH_PROVIDERS[provider]).id);
    }

    start(provider: OAuthProvider, req: FastifyRequest): OAuthStart {
        const config = OAUTH_PROVIDERS[provider];
        const client = clientOf(config);
        const state = crypto.randomBytes(24).toString('base64url');
        const url = new URL(config.authorizeUrl);

        url.search = new URLSearchParams({
            response_type: 'code',
            client_id: client.id ?? '',
            redirect_uri: redirectUri(req, client.callbackUrl, provider),
            scope: config.scope.join(' '),
            state
        }).toString();

        return {
            url: url.toString(),
            setCookie: stateCookie(req, state, STATE_TTL_SECONDS)
        };
    }

    async complete(provider: OAuthProvider, query: OAuthCallbackQuery, req: FastifyRequest): Promise<OAuthOutcome> {
        const expected = parseCookie(req.headers.cookie ?? '')[STATE_COOKIE];
        if (!query.state || !expected || query.state !== expected) {
            return { errorCode: OAuthErrors.StateInvalid().message };
        }
        if (query.error === 'access_denied') return { errorCode: OAuthErrors.Denied().message };
        if (!query.code) return { errorCode: OAuthErrors.StrategyFailed().message };

        const config = OAUTH_PROVIDERS[provider];
        try {
            const accessToken = await exchangeCode(config, query.code, redirectUri(req, clientOf(config).callbackUrl, provider));
            const profile = await config.profile(accessToken);
            const email = profile.email?.trim();
            if (!email) return { errorCode: OAuthErrors.StrategyFailed().message };

            const { token } = await authService.oauthLogin({
                email: email.toLowerCase(),
                firstName: profile.firstName?.trim() || undefined,
                lastName: profile.lastName?.trim() || undefined,
                avatar: profile.avatar?.trim() || undefined,
                oauthProvider: provider,
                oauthId: profile.id,
                ip: req.ip || 'unknown',
                userAgent: req.headers['user-agent'] || 'unknown'
            });

            return { token };
        } catch (error: unknown) {
            logger.warn(`@oauth: ${provider} sign-in failed: ${error instanceof Error ? error.message : String(error)}`);
            return { errorCode: error instanceof RuntimeError ? error.message : OAuthErrors.StrategyFailed().message };
        }
    }
}

export default new OAuthService();
