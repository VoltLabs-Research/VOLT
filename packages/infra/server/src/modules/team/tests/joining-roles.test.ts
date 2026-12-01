import { describe, expect, test } from 'vitest';
import { request } from '@pollium/readable/testing/request';
import { useVoltApp } from '@tests/app';
import TeamMember from '@modules/team/models/TeamMember';
import { teamInvitationRoutes, teamRoutes } from '@volt/contracts/modules/team/routes';
import { TeamRole } from '@volt/contracts/modules/team/access';
import { createTeam, createUser } from '@tests/fixtures';

const roleOf = async (teamId: string, userId: string): Promise<TeamRole> => (await TeamMember.findOneByOrFail({
    team: teamId,
    user: userId
})).role;

// Joining a team never makes anyone its owner: an invitation carries its role, an invite code is open.
describe('joining a team', () => {
    const ctx = useVoltApp();

    test('an accepted invitation gives the role it was sent with', async () => {
        const owner = await createUser();
        const viewer = await createUser('Grace');
        const member = await createUser('Hedy');
        const team = await createTeam(owner.id);
        for (const [user, role] of [[viewer, TeamRole.Viewer], [member, undefined]] as const) {
            const sent = await request(ctx.app, teamInvitationRoutes.send, {
                as: owner.id,
                params: { teamId: team.id },
                body: {
                    email: user.email,
                    ...(role ? { role } : {})
                }
            });
            expect(sent.status).toBe(201);

            const accepted = await request(ctx.app, teamInvitationRoutes.updateStatusPublic, {
                as: user.id,
                params: { invitationId: sent.data()._id },
                body: { status: 'accepted' }
            });
            expect(accepted.status).toBe(204);
        }

        expect(await roleOf(team.id, viewer.id)).toBe(TeamRole.Viewer);
        expect(await roleOf(team.id, member.id)).toBe(TeamRole.Member);
    });

    test('an invite code lets people in as members', async () => {
        const owner = await createUser();
        const joiner = await createUser('Grace');
        const team = await createTeam(owner.id);
        const code = (await request(ctx.app, teamRoutes.generateInviteCode, {
            as: owner.id,
            params: { teamId: team.id }
        })).data().inviteCode;

        const joined = await request(ctx.app, teamRoutes.joinByCode, {
            as: joiner.id,
            params: { code: code! }
        });
        expect(joined.status).toBe(200);

        expect(await roleOf(team.id, joiner.id)).toBe(TeamRole.Member);
    });
});
