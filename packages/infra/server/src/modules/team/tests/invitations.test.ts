import { describe, expect, test } from 'vitest';
import { request } from '@pollium/readable/testing/request';
import { useVoltApp } from '@tests/app';
import { createTeam, createUser } from '@tests/fixtures';
import { SystemRoleNames } from '@core/constants/system-roles';
import TeamInvitation from '@modules/team/models/TeamInvitation';
import TeamRole from '@modules/team/models/TeamRole';
import { TeamInvitationStatus } from '@volt/contracts/modules/team/domain';
import { teamInvitationRoutes } from '@volt/contracts/modules/team/routes';

describe('team invitations', () => {
    const ctx = useVoltApp();

    test('lists a team\'s invitations in the status its query names, pending when it names none', async () => {
        const owner = await createUser();
        const team = await createTeam(owner.id);
        const role = await TeamRole.findOneByOrFail({
            team: team.id,
            name: SystemRoleNames.MEMBER
        });
        for (const status of [TeamInvitationStatus.Pending, TeamInvitationStatus.Accepted]) {
            await TeamInvitation.create({
                team: team.id,
                invitedBy: owner.id,
                invitedUser: null,
                email: `${status}@example.test`,
                token: `token-${status}`,
                role: role.id,
                expiresAt: new Date(Date.now() + 60_000),
                status
            }).save();
        }

        const listed = async (query?: { status: string }) => {
            const res = await request(ctx.app, teamInvitationRoutes.list, {
                as: owner.id,
                params: { teamId: team.id },
                ...(query ? { query } : {})
            });
            expect(res.status).toBe(200);
            return res.json<{ data: Array<{ status: string }> }>().data.map((invitation) => invitation.status);
        };

        expect(await listed()).toEqual([TeamInvitationStatus.Pending]);
        expect(await listed({ status: TeamInvitationStatus.Accepted })).toEqual([TeamInvitationStatus.Accepted]);
    });
});
