import { describe, expect, test, vi } from 'vitest';
import { expectError, request } from '@pollium/readable/testing/request';
import { useVoltApp } from '@tests/app';
import User from '@modules/auth/models/User';
import SecretKey from '@modules/team/models/SecretKey';
import SecretKeyUsageLog from '@modules/team/models/SecretKeyUsageLog';
import { authRoutes } from '@volt/contracts/modules/auth/routes';
import { sessionRoutes } from '@volt/contracts/modules/session/routes';
import { secretKeyRoutes, teamRoutes } from '@volt/contracts/modules/team/routes';
import { bearer, createSecretKey, createTeam, createUser } from '@tests/fixtures';
import { TeamRole } from '@volt/contracts/modules/team/access';

const credentials = {
    email: 'ada@example.test',
    password: 'correct horse battery'
};

describe('authentication', () => {
    const ctx = useVoltApp();

    const signUp = async (): Promise<string> => {
        const res = await request(ctx.app, authRoutes.signUp, {
            body: {
                ...credentials,
                firstName: 'Ada',
                lastName: 'Lovelace'
            }
        });
        expect(res.status).toBe(201);

        return res.data().token;
    };

    test('lets a user token with an active session in', async () => {
        const token = await signUp();

        const res = await request(ctx.app, authRoutes.getMyAccount, { headers: bearer(token) });

        expect(res.status).toBe(200);
        expect(res.data().email).toBe(credentials.email);
    });

    test('keeps the name as its owner wrote it', async () => {
        const token = await signUp();
        const renamed = await request(ctx.app, authRoutes.updateMyAccount, {
            headers: bearer(token),
            body: { fullName: '  Ada   McLovelace van der Berg ' }
        });
        expect(renamed.status).toBe(200);

        const account = (await request(ctx.app, authRoutes.getMyAccount, { headers: bearer(token) })).data();
        expect([account.firstName, account.lastName]).toEqual(['Ada', 'McLovelace van der Berg']);
    });

    test('refuses a request without a token, and a token it did not sign', async () => {
        expectError(await request(ctx.app, authRoutes.getMyAccount), 401, 'Auth::Unauthorized');
        expectError(await request(ctx.app, authRoutes.getMyAccount, { headers: bearer('not-a-token') }), 401, 'Auth::InvalidToken');
    });

    test('refuses the token of a revoked session and keeps the others', async () => {
        const revoked = await signUp();
        const signIn = await request(ctx.app, authRoutes.signIn, { body: credentials });
        const current = signIn.data().token;

        const sessions = (await request(ctx.app, sessionRoutes.getActiveSessions, { headers: bearer(current) })).data();
        const other = sessions.find((session) => !session.isCurrent);
        expect(other).toBeDefined();

        const revoke = await request(ctx.app, sessionRoutes.revokeSession, {
            headers: bearer(current),
            params: { sessionId: other!._id }
        });
        expect(revoke.status).toBe(204);

        expectError(await request(ctx.app, authRoutes.getMyAccount, { headers: bearer(revoked) }), 401, 'Auth::InvalidToken');
        expect((await request(ctx.app, authRoutes.getMyAccount, { headers: bearer(current) })).status).toBe(200);
    });

    test('signing out ends the token\'s session and no other', async () => {
        const other = await signUp();
        const current = (await request(ctx.app, authRoutes.signIn, { body: credentials })).data().token;

        expect((await request(ctx.app, authRoutes.signOut, { headers: bearer(current) })).status).toBe(204);

        expectError(await request(ctx.app, authRoutes.getMyAccount, { headers: bearer(current) }), 401, 'Auth::InvalidToken');
        expect((await request(ctx.app, authRoutes.getMyAccount, { headers: bearer(other) })).status).toBe(200);
    });

    test('changing the password ends every older session, which the sessions page stops listing', async () => {
        const older = await signUp();
        const changed = await request(ctx.app, authRoutes.updatePassword, {
            headers: bearer(older),
            body: {
                passwordCurrent: credentials.password,
                password: 'a brand new passphrase'
            }
        });
        expect(changed.status).toBe(200);
        const current = changed.data().token;

        expectError(await request(ctx.app, authRoutes.getMyAccount, { headers: bearer(older) }), 401, 'Auth::InvalidToken');
        const sessions = (await request(ctx.app, sessionRoutes.getActiveSessions, { headers: bearer(current) })).data();
        expect(sessions.map((session) => session.isCurrent)).toEqual([true]);
    });

    test('refuses a token issued before the password changed', async () => {
        const token = await signUp();
        await User.update({ email: credentials.email }, { passwordChangedAt: new Date(Date.now() + 60_000) });

        expectError(await request(ctx.app, authRoutes.getMyAccount, { headers: bearer(token) }), 401, 'Auth::InvalidToken');
    });

    test('answers a wrong password with VOLT\'s own code', async () => {
        await signUp();

        const res = await request(ctx.app, authRoutes.signIn, {
            body: {
                ...credentials,
                password: 'wrong password'
            }
        });

        expect(res.status).toBe(401);
        expect(res.json()).toEqual({ error: 'Auth::CredentialsInvalid' });
    });

    test('signs a secret key in as its team, with its role, and logs what it did', async () => {
        const owner = await createUser();
        const team = await createTeam(owner.id);
        const key = await createSecretKey(team.id, owner.id);

        const current = await request(ctx.app, secretKeyRoutes.current, { headers: bearer(key) });
        expect(current.status).toBe(200);
        expect(current.json<{ data: { team: string } }>().data.team).toBe(team.id);

        await vi.waitFor(async () => {
            expect(await SecretKeyUsageLog.countBy({ team: team.id })).toBe(1);
        });
        const [usage] = await SecretKeyUsageLog.findBy({ team: team.id });
        expect(usage).toMatchObject({
            method: 'GET',
            path: secretKeyRoutes.current.path,
            statusCode: 200
        });
        expect((await SecretKey.findOneByOrFail({ team: team.id })).lastUsedAt).not.toBeNull();
    });

    test('keeps a secret key to its own team and to what its role grants', async () => {
        const owner = await createUser();
        const team = await createTeam(owner.id);
        const otherTeam = await createTeam(owner.id, 'Other');
        const viewerKey = await createSecretKey(team.id, owner.id);

        expectError(await request(ctx.app, teamRoutes.getById, {
            headers: bearer(viewerKey),
            params: { teamId: otherTeam.id }
        }), 403, 'Team::AccessDenied');
        expectError(await request(ctx.app, teamRoutes.getById, {
            headers: bearer(viewerKey),
            params: { teamId: team.id }
        }), 403, 'RBAC::InsufficientPermissions:member');

        // The key speaks with its own role, below its Owner creator's.
        const role = await request(ctx.app, teamRoutes.getMyRole, {
            headers: bearer(viewerKey),
            params: { teamId: team.id }
        });
        expect(role.json()).toEqual({ data: { role: TeamRole.Viewer } });
    });

    test('refuses a revoked secret key', async () => {
        const owner = await createUser();
        const team = await createTeam(owner.id);
        const key = await createSecretKey(team.id, owner.id);
        await SecretKey.update({ team: team.id }, { isActive: false });

        expectError(await request(ctx.app, secretKeyRoutes.current, { headers: bearer(key) }), 401, 'SecretKey::Invalid');
    });
});
