import { describe, expect, test } from 'vitest';
import { useApp } from '@pollium/readable/testing/harness';
import { expectError, request } from '@pollium/readable/testing/request';
import { createApp } from '@/app';
import { SystemRoleNames } from '@core/constants/system-roles';
import User from '@modules/auth/models/User';
import TeamInvitation from '@modules/team/models/TeamInvitation';
import TeamRole from '@modules/team/models/TeamRole';
import Trajectory from '@modules/trajectory/models/Trajectory';
import clusterService from '@modules/cluster/services/core/ClusterService';
import { authRoutes } from '@volt/contracts/modules/auth/routes';
import { teamInvitationRoutes, teamRoleRoutes } from '@volt/contracts/modules/team/routes';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import { TeamInvitationStatus } from '@volt/contracts/modules/team/domain';
import { createTeam, createUser } from '@tests/fixtures';

// What a caller must never get: a role that can never be removed, another team's data through
// their own team's path, and the secrets an answer would otherwise carry.
describe('what answers never expose', () => {
    const ctx = useApp({ createApp: () => createApp() });

    test('a created role is never a system role, whatever the body says', async () => {
        const owner = await createUser();
        const team = await createTeam(owner.id);

        const res = await request(ctx.app, teamRoleRoutes.create, {
            as: owner.id,
            params: { teamId: team.id },
            body: {
                name: 'Reviewer',
                permissions: ['trajectory:read'],
                isSystem: true
            } as never
        });

        expect(res.status).toBe(201);
        expect((await TeamRole.findOneByOrFail({ id: res.data()._id })).isSystem).toBe(false);
    });

    test('another team\'s trajectory is not reached through one\'s own team', async () => {
        const intruder = await createUser();
        const own = await createTeam(intruder.id);
        const other = await createTeam((await createUser('Grace')).id, 'Other');
        const cluster = await clusterService.create({
            teamId: other.id,
            userId: other.owner,
            name: 'Their cluster'
        });
        const foreign = await Trajectory.create({
            name: 'Theirs',
            team: other.id,
            createdBy: other.owner,
            storageClusterId: cluster.teamCluster._id
        }).save();

        const params = {
            teamId: own.id,
            trajectoryId: foreign.id
        };
        expectError(await request(ctx.app, trajectoryRoutes.get, {
 as: intruder.id, params 
}), 404, 'Trajectory::NotFound');
        expectError(await request(ctx.app, trajectoryRoutes.update, {
 as: intruder.id, params, body: { name: 'Mine' } 
}), 404, 'Trajectory::NotFound');
        expect((await Trajectory.findOneByOrFail({ id: foreign.id })).name).toBe('Theirs');
    });

    test('the public invitation route leaves out the invitation\'s token', async () => {
        const owner = await createUser();
        const team = await createTeam(owner.id);
        const role = await TeamRole.findOneByOrFail({
 team: team.id, name: SystemRoleNames.MEMBER 
});
        const invitation = await TeamInvitation.create({
            team: team.id,
            invitedBy: owner.id,
            invitedUser: null,
            email: 'grace@example.test',
            token: 'invitation-secret-token',
            role: role.id,
            expiresAt: new Date(Date.now() + 60_000),
            acceptedAt: null,
            status: TeamInvitationStatus.Pending
        }).save();

        const res = await request(ctx.app, teamInvitationRoutes.getByIdPublic, {
            as: (await createUser('Grace')).id,
            params: { invitationId: invitation.id }
        });

        expect(res.status).toBe(200);
        expect(res.body).not.toContain('invitation-secret-token');
    });

    test('an account answer leaves out the id the OAuth provider gave it', async () => {
        const user = await createUser();
        await User.update({ id: user.id }, {
 oauthProvider: 'github' as User['oauthProvider'], oauthId: 'provider-account-id' 
});

        const res = await request(ctx.app, authRoutes.getMyAccount, { as: user.id });

        expect(res.status).toBe(200);
        expect(res.body).not.toContain('provider-account-id');
        expect(res.data()).not.toHaveProperty('oauthId');
    });
});
