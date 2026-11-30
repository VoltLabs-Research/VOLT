import eventBus from '@shared/events/PostgresEventBus';
import TeamMember from '@modules/team/models/TeamMember';
import TeamRole from '@modules/team/models/TeamRole';
import { paginate, type Page } from '@shared/persistence/paginate';
import type { Paginated } from '@pollium/readable/http/responses';
import type { CreateTeamRoleInput, UpdateTeamRoleInput } from '@volt/contracts/modules/team/http';
import { TeamRoleErrors } from '@volt/contracts/modules/team/errors';

export const TEAM_ROLE_PAGE = {
    defaultLimit: 10,
    maxLimit: 500
};

class TeamRoleService{
    async listByTeamId(teamId: string, page: Page): Promise<Paginated<TeamRole>>{
        const [roles, total] = await TeamRole.findAndCount({
            where: { team: teamId },
            skip: page.offset,
            take: page.limit
        });

        return paginate([roles, total], page);
    }

    // A role is reached only through the team it belongs to.
    async getById(teamId: string, roleId: string): Promise<TeamRole>{
        const role = await TeamRole.findOneBy({
            id: roleId,
            team: teamId
        });
        if(!role){
            throw TeamRoleErrors.NotFound();
        }
        return role;
    }

    async create(teamId: string, userId: string, input: CreateTeamRoleInput): Promise<TeamRole>{
        const newRole = await TeamRole.create({
            team: teamId,
            name: input.name,
            permissions: [...new Set(input.permissions ?? [])],
            // System roles come only with a new team: a role made here can always be renamed and deleted.
            isSystem: false
        }).save();

        await eventBus.emit('team-role.created', {
            teamRoleId: newRole.id,
            teamId: newRole.team,
            name: newRole.name,
            userId
        });

        return newRole;
    }

    async updateById(teamId: string, roleId: string, input: UpdateTeamRoleInput): Promise<TeamRole>{
        const currentRole = await this.getById(teamId, roleId);
        if(currentRole.isSystem && input.name && input.name !== currentRole.name){
            throw TeamRoleErrors.IsSystem();
        }

        const teamRole = await Object.assign(currentRole, {
            ...(input.permissions !== undefined && { permissions: input.permissions }),
            ...(!currentRole.isSystem && input.name !== undefined && { name: input.name })
        }).save();

        await eventBus.emit('team-role.updated', {
            teamRoleId: teamRole.id,
            teamId: teamRole.team,
            name: teamRole.name,
            permissions: teamRole.permissions ?? []
        });

        return teamRole;
    }

    async deleteById(teamId: string, roleId: string, userId: string): Promise<{ success: boolean }>{
        const roleToDelete = await this.getById(teamId, roleId);
        if(roleToDelete.isSystem){
            throw TeamRoleErrors.IsSystem();
        }

        const memberRole = await TeamRole.findOneBy({
            team: teamId,
            name: 'Member',
            isSystem: true
        });
        if(!memberRole){
            throw TeamRoleErrors.NotFound();
        }

        await TeamMember.update({
            team: teamId,
            role: roleId
        }, { role: memberRole.id });

        await roleToDelete.remove();

        await eventBus.emit('team-role.deleted', {
            teamRoleId: roleId,
            teamId,
            userId,
            roleName: roleToDelete.name ?? ''
        });

        return { success: true };
    }
}

export default new TeamRoleService();
