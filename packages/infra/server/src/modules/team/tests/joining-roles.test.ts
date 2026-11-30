import { describe, expect, test } from 'vitest';
import { request } from '@pollium/readable/testing/request';
import { useVoltApp } from '@tests/app';
import TeamMember from '@modules/team/models/TeamMember';
import TeamRole from '@modules/team/models/TeamRole';
import { teamInvitationRoutes, teamRoutes } from '@volt/contracts/modules/team/routes';
import { createTeam, createUser } from '@tests/fixtures';

const roleOf = async (teamId: string, userId: string): Promise<string | undefined> => {
    const member = await TeamMember.findOneByOrFail({
        team: teamId,
        user: userId
    });
    return (await TeamRole.findOneByOrFail({ id: member.role })).name;
};

// Joining a team never makes anyone its owner: an invitation carries its role, an invite code is open.
describe('joining a team', () => {
    const ctx = useVoltApp();

    test('an accepted invitation gives the role it was sent with', async () => {
        const owner = await createUser();
        const viewer = await createUser('Grace');
        const member = await createUser('Hedy');
        const team = await createTeam(owner.id);
        const viewerRole = await TeamRole.findOneByOrFail({
            team: team.id,
            name: 'Viewer'
        });

        for (const [user, roleId] of [[viewer, viewerRole.id], [member, undefined]] as const) {
            const sent = await request(ctx.app, teamInvitationRoutes.send, {
                as: owner.id,
                params: { teamId: team.id },
                body: {
                    email: user.email,
                    ...(roleId ? { roleId } : {})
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

        expect(await roleOf(team.id, viewer.id)).toBe('Viewer');
        expect(await roleOf(team.id, member.id)).toBe('Member');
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

        expect(await roleOf(team.id, joiner.id)).toBe('Member');
    });
});
