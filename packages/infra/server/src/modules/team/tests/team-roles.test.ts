import { describe, expect, test } from 'vitest';
import { eventBus } from '@pollium/readable/events/EventBus';
import { expectError, request } from '@pollium/readable/testing/request';
import { useVoltApp } from '@tests/app';
import { addMember, createTeam, createUser } from '@tests/fixtures';
import Team from '@modules/team/models/Team';
import TeamMember from '@modules/team/models/TeamMember';
import teamService from '@modules/team/services/TeamService';
import teamMemberService from '@modules/team/services/TeamMemberService';
import secretKeyService from '@modules/team/services/SecretKeyService';
import { teamMemberRoutes, teamRoutes } from '@volt/contracts/modules/team/routes';
import { TeamAccess, TeamArea, TeamRole, canAccessTeamArea } from '@volt/contracts/modules/team/access';

interface Lab {
    teamId: string;
    ownerId: string;
    members: Record<'admin' | 'member' | 'viewer', TeamMember>;
}

const join = async (teamId: string, role: TeamRole, name: string): Promise<TeamMember> =>
    addMember(teamId, (await createUser(name)).id, role);

const newLab = async (): Promise<Lab> => {
    const owner = await createUser('Owner');
    const team = await createTeam(owner.id);

    return {
        teamId: team.id,
        ownerId: owner.id,
        members: {
            admin: await join(team.id, TeamRole.Admin, 'Admin'),
            member: await join(team.id, TeamRole.Member, 'Member'),
            viewer: await join(team.id, TeamRole.Viewer, 'Viewer')
        }
    };
};

describe('fixed team roles', () => {
    const ctx = useVoltApp();

    test('each role may do what the roles below it may', () => {
        expect(canAccessTeamArea(TeamRole.Admin, TeamArea.Team, TeamAccess.Read)).toBe(true);
        expect(canAccessTeamArea(TeamRole.Admin, TeamArea.Team, TeamAccess.Write)).toBe(false);
        expect(canAccessTeamArea(TeamRole.Member, TeamArea.Plugin, TeamAccess.Write)).toBe(true);
        expect(canAccessTeamArea(TeamRole.Viewer, TeamArea.Trajectory, TeamAccess.Read)).toBe(true);
        expect(canAccessTeamArea(TeamRole.Viewer, TeamArea.Trajectory, TeamAccess.Write)).toBe(false);
        expect(canAccessTeamArea(TeamRole.Viewer, TeamArea.Cluster, TeamAccess.Read)).toBe(true);
        expect(canAccessTeamArea(TeamRole.Admin, TeamArea.Cluster, TeamAccess.Write)).toBe(false);
        expect(canAccessTeamArea(null, TeamArea.Trajectory, TeamAccess.Read)).toBe(false);
    });

    test('the creator of a team is its Owner', async () => {
        const lab = await newLab();

        expect(await teamService.roleOf(lab.teamId, lab.ownerId)).toBe(TeamRole.Owner);
    });

    test('a member reads their own role', async () => {
        const lab = await newLab();

        const res = await request(ctx.app, teamRoutes.getMyRole, {
            as: lab.members.viewer.user,
            params: { teamId: lab.teamId }
        });
        expect(res.json()).toEqual({ data: { role: TeamRole.Viewer } });
    });

    test('an Admin changes a Member but cannot make anyone an Owner', async () => {
        const lab = await newLab();

        const promoted = await request(ctx.app, teamMemberRoutes.update, {
            as: lab.members.admin.user,
            params: {
                teamId: lab.teamId,
                teamMemberId: lab.members.viewer.id
            },
            body: { role: TeamRole.Member }
        });
        expect(promoted.status).toBe(200);
        expect((await TeamMember.findOneByOrFail({ id: lab.members.viewer.id })).role).toBe(TeamRole.Member);

        expectError(await request(ctx.app, teamMemberRoutes.update, {
            as: lab.members.admin.user,
            params: {
                teamId: lab.teamId,
                teamMemberId: lab.members.member.id
            },
            body: { role: TeamRole.Owner }
        }), 403, 'RBAC::InsufficientPermissions:owner');
    });

    test('tells the team when a member\'s role changes, so that member\'s tabs ask for it again', async () => {
        const lab = await newLab();
        const heard: EventMap['team-member.updated'][] = [];
        eventBus.subscribe('team-member.updated', (payload) => {
            heard.push(payload as EventMap['team-member.updated']);
        });

        await request(ctx.app, teamMemberRoutes.update, {
            as: lab.members.admin.user,
            params: {
                teamId: lab.teamId,
                teamMemberId: lab.members.viewer.id
            },
            body: { role: TeamRole.Member }
        });
        await eventBus.settled();

        expect(heard).toContainEqual({
            teamMemberId: lab.members.viewer.id,
            teamId: lab.teamId,
            userId: lab.members.viewer.user,
            role: TeamRole.Member
        });
    });

    test('a Member changes nobody', async () => {
        const lab = await newLab();

        expectError(await request(ctx.app, teamMemberRoutes.update, {
            as: lab.members.member.user,
            params: {
                teamId: lab.teamId,
                teamMemberId: lab.members.viewer.id
            },
            body: { role: TeamRole.Member }
        }), 403, 'RBAC::InsufficientPermissions:admin');
    });

    test('an Admin cannot change or remove an Owner', async () => {
        const lab = await newLab();
        const owner = await TeamMember.findOneByOrFail({
            team: lab.teamId,
            user: lab.ownerId
        });

        await expect(teamMemberService.updateById(lab.teamId, owner.id, TeamRole.Admin, { role: TeamRole.Viewer }))
            .rejects.toThrow('RBAC::InsufficientPermissions:owner');
        expectError(await request(ctx.app, teamMemberRoutes.remove, {
            as: lab.members.admin.user,
            params: {
                teamId: lab.teamId,
                teamMemberId: owner.id
            }
        }), 403, 'RBAC::InsufficientPermissions:owner');
        expect(await TeamMember.existsBy({ id: owner.id })).toBe(true);
    });

    test('the last Owner cannot step down', async () => {
        const lab = await newLab();
        const owner = await TeamMember.findOneByOrFail({
            team: lab.teamId,
            user: lab.ownerId
        });

        expectError(await request(ctx.app, teamMemberRoutes.update, {
            as: lab.ownerId,
            params: {
                teamId: lab.teamId,
                teamMemberId: owner.id
            },
            body: { role: TeamRole.Admin }
        }), 400, 'Team::LastOwner');

        await teamMemberService.updateById(lab.teamId, lab.members.admin.id, TeamRole.Owner, { role: TeamRole.Owner });
        const steppedDown = await teamMemberService.updateById(lab.teamId, owner.id, TeamRole.Owner, { role: TeamRole.Admin });
        expect(steppedDown.role).toBe(TeamRole.Admin);
    });

    test('a member is found only through their own team', async () => {
        const lab = await newLab();
        const other = await newLab();

        await expect(teamMemberService.updateById(other.teamId, lab.members.member.id, TeamRole.Owner, { role: TeamRole.Viewer }))
            .rejects.toThrow('TeamMember::NotFound');
        await expect(teamMemberService.deleteById(other.teamId, lab.members.member.id, TeamRole.Owner))
            .rejects.toThrow('TeamMember::NotFound');
        expect((await TeamMember.findOneByOrFail({ id: lab.members.member.id })).role).toBe(TeamRole.Member);
    });

    test('an Admin manages invite codes and a Member does not', async () => {
        const lab = await newLab();
        const adminUser = lab.members.admin.user;

        expect(await teamService.checkInvitePermission(lab.teamId, adminUser)).toEqual({ canInvite: true });
        expect(await teamService.checkInvitePermission(lab.teamId, lab.members.member.user)).toEqual({ canInvite: false });
        expect((await teamService.generateInviteCode(lab.teamId, adminUser)).inviteCode).toBeTruthy();
        await expect(teamService.deleteInviteCode(lab.teamId, lab.members.member.user))
            .rejects.toThrow('RBAC::InsufficientPermissions:admin');
        expect((await Team.findOneByOrFail({ id: lab.teamId })).inviteCode).toBeTruthy();
    });

    test('a secret key gets no role above its creator\'s', async () => {
        const lab = await newLab();

        await expect(secretKeyService.create(lab.teamId, lab.members.admin.user, TeamRole.Admin, {
            role: TeamRole.Owner,
            name: 'ci'
        })).rejects.toThrow('RBAC::InsufficientPermissions:owner');

        const created = await secretKeyService.create(lab.teamId, lab.ownerId, TeamRole.Owner, {
            role: TeamRole.Viewer,
            name: 'ci'
        });
        expect(created.role).toBe(TeamRole.Viewer);
    });
});
