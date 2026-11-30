import { describe, expect, test } from 'vitest';
import { useApp } from '@pollium/readable/testing/harness';
import { expectError, request } from '@pollium/readable/testing/request';
import { createApp } from '@/app';
import { secretKeyRoutes, teamRoleRoutes } from '@volt/contracts/modules/team/routes';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import { addMember, createTeam, createUser } from '@tests/fixtures';

describe('error answers', () => {
    const ctx = useApp({ createApp: () => createApp() });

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

    test('an RBAC refusal carries the permission the role lacks', async () => {
        const owner = await createUser();
        const member = await createUser('Grace');
        const team = await createTeam(owner.id);
        await addMember(team.id, member.id);

        const res = await request(ctx.app, teamRoleRoutes.create, {
            as: member.id,
            params: { teamId: team.id },
            body: {
 name: 'Reviewer', permissions: [] 
}
        });

        expectError(res, 403, 'RBAC::InsufficientPermissions:team-role:create');
        expect(res.json()).toEqual({ error: 'RBAC::InsufficientPermissions:team-role:create' });
    });
});
