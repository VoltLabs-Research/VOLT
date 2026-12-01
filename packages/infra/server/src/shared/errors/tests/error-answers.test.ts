import { describe, expect, test } from 'vitest';
import { expectError, request } from '@pollium/readable/testing/request';
import { useVoltApp } from '@tests/app';
import { secretKeyRoutes, teamInvitationRoutes } from '@volt/contracts/modules/team/routes';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import { addMember, createTeam, createUser } from '@tests/fixtures';

describe('error answers', () => {
    const ctx = useVoltApp();

    test('a module error answers only its code, with its own status', async () => {
        const user = await createUser();

        const res = await request(ctx.app, secretKeyRoutes.current, { as: user.id });

        expect(res.status).toBe(403);
        expect(res.json()).toEqual({ error: 'SecretKey::Required' });
    });

    test('a refused field names itself and nothing else', async () => {
        const user = await createUser();
        const team = await createTeam(user.id);

        const res = await request(ctx.app, trajectoryRoutes.downloadSamples, {
            as: user.id,
            params: {
 teamId: team.id, filename: 'notes.txt' 
}
        });

        expect(res.status).toBe(400);
        expect(res.json()).toEqual({
            error: 'Request::ValidationFailed',
            errors: { filename: 'Expected a .zip file' }
        });
    });

    test('an RBAC refusal names the lowest role that may do it', async () => {
        const owner = await createUser();
        const member = await createUser('Grace');
        const team = await createTeam(owner.id);
        await addMember(team.id, member.id);

        const res = await request(ctx.app, teamInvitationRoutes.send, {
            as: member.id,
            params: { teamId: team.id },
            body: { email: owner.email }
        });

        expectError(res, 403, 'RBAC::InsufficientPermissions:admin');
        expect(res.json()).toEqual({ error: 'RBAC::InsufficientPermissions:admin' });
    });
});
