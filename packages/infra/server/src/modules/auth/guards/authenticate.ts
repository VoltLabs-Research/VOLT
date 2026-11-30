import crypto from 'node:crypto';
import User from '@modules/auth/models/User';
import authSessionService from '@modules/auth/services/AuthSessionService';
import jwtTokenService from '@modules/auth/services/JwtTokenService';
import Session from '@modules/session/models/Session';
import SecretKey from '@modules/team/models/SecretKey';
import { logSecretKeyUsageRequest } from '@modules/team/services/secret-key/SecretKeyUsageAnalyticsQueries';
import { AuthenticationType } from '@shared/contracts/types/Principal';
import { SecretKeyErrors } from '@volt/contracts/modules/team/errors';
import logger from '@shared/logger';
import { SessionActivityType } from '@volt/contracts/modules/session/domain';
import type { Authenticate, SignTestToken } from '@pollium/readable/auth/authentication';
import type { Principal } from '@pollium/readable/auth/sessions';
import type { FastifyReply, FastifyRequest } from 'fastify';

const SECRET_KEY_PREFIX = 'vsk_';

const signInWithSecretKey = async (token: string): Promise<Principal> => {
    const keyHash = crypto.createHash('sha256').update(token).digest('hex');
    const secretKey = await SecretKey.findOne({
        where: {
            keyHash,
            isActive: true
        },
        relations: { roleRef: true }
    });
    if (!secretKey) throw SecretKeyErrors.Invalid();

    await SecretKey.update({ id: secretKey.id }, { lastUsedAt: new Date() });
    logger.info(`@authentication authType=${AuthenticationType.SecretKey} secretKeyId=${secretKey.id} teamId=${secretKey.team}`);

    return {
        userId: secretKey.createdBy,
        authType: AuthenticationType.SecretKey,
        token,
        secretKeyId: secretKey.id,
        secretKeyTeamId: secretKey.team,
        secretKeyRoleId: secretKey.roleRef?.id || secretKey.role,
        teamPermissions: secretKey.roleRef?.permissions ?? []
    };
};

// A user token signs in only while its Session row is active, which is how a session is revoked, and
// only if the password has not changed since the token was issued. Any other token is refused as
// Readable refuses one, Auth::InvalidToken, which ends the web app's session.
const signInWithUserToken = async (token: string, req: FastifyRequest): Promise<Principal | null> => {
    const decoded = await jwtTokenService.verify(token);
    if (!decoded) return null;

    const user = await User.findOneBy({ id: decoded.id });
    if (!user || user.isPasswordChangedAfterTokenIssued(decoded.iat ?? 0)) return null;

    const session = await Session.findOneBy({
        token,
        isActive: true
    });
    if (!session) return null;

    req.sessionExpiresAt = decoded.exp;
    logger.debug(`@authentication authType=${AuthenticationType.User} userId=${user.id}`);

    return {
        userId: user.id,
        authType: AuthenticationType.User,
        token,
        sessionId: session.id,
        teamPermissions: []
    };
};

export const authenticate: Authenticate = (token, req) => token.startsWith(SECRET_KEY_PREFIX)
    ? signInWithSecretKey(token)
    : signInWithUserToken(token, req);

// A test signs in as a user the way the app does: a token with an active session behind it.
export const signTestToken: SignTestToken = (userId) => authSessionService.createSessionWithToken({
    userId,
    ip: '127.0.0.1',
    userAgent: 'test',
    activityType: SessionActivityType.Login
});

// Every request a secret key made is logged once it is answered, with the status it got.
export const recordSecretKeyUsage = (req: FastifyRequest, reply: FastifyReply): void => {
    const principal = req.principal;
    if (principal?.authType !== AuthenticationType.SecretKey || !principal.secretKeyId || !principal.secretKeyTeamId) return;

    logSecretKeyUsageRequest({
        secretKey: principal.secretKeyId,
        team: principal.secretKeyTeamId,
        method: req.method,
        path: req.routeOptions.url ?? req.url,
        statusCode: reply.statusCode,
        responseTime: Math.round(reply.elapsedTime),
        ip: req.ip || 'unknown',
        userAgent: req.headers['user-agent'] || 'unknown'
    }).catch((error: unknown) => {
        logger.warn(error, '@authentication: failed to log secret key usage');
    });
};
