import { describe, expect, test } from 'vitest';
import { expectError, request } from '@pollium/readable/testing/request';
import { useVoltApp } from '@tests/app';
import { SystemRoleNames } from '@core/constants/system-roles';
import Team from '@modules/team/models/Team';
import TeamMember from '@modules/team/models/TeamMember';
import TeamRole from '@modules/team/models/TeamRole';
import { teamMemberRoutes, teamRoleRoutes, teamRoutes } from '@volt/contracts/modules/team/routes';
import { addMember, createTeam, createUser } from '@tests/fixtures';

describe('team guard', () => {
    const ctx = useVoltApp();

    test('lets a member in to what their role grants', async () => {
        const owner = await createUser();
        const member = await createUser('Grace');
        const team = await createTeam(owner.id);
        await addMember(team.id, member.id);

        const res = await request(ctx.app, teamRoutes.getById, {
            as: member.id,
            params: { teamId: team.id }
        });

        expect(res.status).toBe(200);
        expect(res.data()._id).toBe(team.id);
    });

    test('refuses a member what their role does not grant, by the method of the request', async () => {
        const owner = await createUser();
        const member = await createUser('Grace');
        const team = await createTeam(owner.id);
        await addMember(team.id, member.id);

        expectError(await request(ctx.app, teamRoutes.updateById, {
            as: member.id,
            params: { teamId: team.id },
            body: { name: 'Taken' }
        }), 403, 'RBAC::InsufficientPermissions:team:update');
        expect((await Team.findOneByOrFail({ id: team.id })).name).toBe('Lab');
    });

    test('refuses someone who is not a member of the team', async () => {
        const owner = await createUser();
        const stranger = await createUser('Eve');
        const team = await createTeam(owner.id);

        expectError(await request(ctx.app, teamRoutes.getById, {
            as: stranger.id,
            params: { teamId: team.id }
        }), 403, 'Team::MembershipForbidden');
    });

    test('pages a team\'s members by limit and offset', async () => {
        const owner = await createUser();
        const team = await createTeam(owner.id);
        await addMember(team.id, (await createUser('Grace')).id);
        await addMember(team.id, (await createUser('Alan')).id);

        const res = await request(ctx.app, teamMemberRoutes.list, {
            as: owner.id,
            params: { teamId: team.id },
            query: {
                limit: 2,
                offset: 1
            }
        });

        expect(res.status).toBe(200);
        const body = res.json<{ data: unknown[]; meta: Record<string, number> }>();
        expect(body.data).toHaveLength(2);
        expect(body.meta).toEqual({
            total: 3,
            limit: 2,
            offset: 1
        });
        expect(Object.keys(body)).toEqual(['data', 'meta']);
    });

    test('removes a member by the id the other member routes name', async () => {
        const owner = await createUser();
        const team = await createTeam(owner.id);
        const membership = await addMember(team.id, (await createUser('Grace')).id);

        const res = await request(ctx.app, teamMemberRoutes.remove, {
            as: owner.id,
            params: {
                teamId: team.id,
                teamMemberId: membership.id
            }
        });

        expect(res.status).toBe(204);
        expect(await TeamMember.findOneBy({ id: membership.id })).toBeNull();
    });

    // A team id in the body or the query once replaced the one in the path that the guard had checked.
    describe('acts only on the team of the path', () => {
        const twoTeams = async () => {
            const intruder = await createUser('Eve');
            const victim = await createUser('Bob');
            const own = await createTeam(intruder.id, 'Own');
            const other = await createTeam(victim.id, 'Other');

            return {
                intruder,
                own,
                other
            };
        };

        test('a body teamId does not move an update to another team', async () => {
            const { intruder, own, other } = await twoTeams();

            const res = await request(ctx.app, teamRoutes.updateById, {
                as: intruder.id,
                params: { teamId: own.id },
                body: {
                    name: 'Renamed',
                    teamId: other.id
                } as never
            });

            expect(res.status).toBe(200);
            expect((await Team.findOneByOrFail({ id: own.id })).name).toBe('Renamed');
            expect((await Team.findOneByOrFail({ id: other.id })).name).toBe('Other');
        });

        test('a query teamId does not list another team\'s members', async () => {
            const { intruder, own, other } = await twoTeams();

            const res = await request(ctx.app, teamMemberRoutes.list, {
                as: intruder.id,
                params: { teamId: own.id },
                query: { teamId: other.id }
            });

            expect(res.status).toBe(200);
            const members = res.json<{ data: Array<{ team: unknown }> }>().data;
            expect(members).toHaveLength(1);
            expect(members.every((member) => JSON.stringify(member).includes(own.id))).toBe(true);
            expect(JSON.stringify(members)).not.toContain(other.id);
        });

        test('another team\'s role is not reached through one\'s own team', async () => {
            const { intruder, own, other } = await twoTeams();
            const foreignRole = await TeamRole.findOneByOrFail({
                team: other.id,
                name: SystemRoleNames.OWNER
            });

            expectError(await request(ctx.app, teamRoleRoutes.get, {
                as: intruder.id,
                params: {
                    teamId: own.id,
                    roleId: foreignRole.id
                }
            }), 404, 'TeamRole::NotFound');
            expectError(await request(ctx.app, teamRoleRoutes.update, {
                as: intruder.id,
                params: {
                    teamId: own.id,
                    roleId: foreignRole.id
                },
                body: { permissions: [] }
            }), 404, 'TeamRole::NotFound');
            expect((await TeamRole.findOneByOrFail({ id: foreignRole.id })).permissions).toEqual(['*']);
        });
    });
});
