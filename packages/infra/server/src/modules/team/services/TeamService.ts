import { eventBus } from '@pollium/readable/events/EventBus';
import Team from '@modules/team/models/Team';
import TeamMember from '@modules/team/models/TeamMember';
import teamMembershipService from '@modules/team/services/team/TeamMembershipService';
import { addTeamToUser } from '@modules/team/services/team/user-team-links';
import deploymentSettingsService from '@modules/system/services/DeploymentSettingsService';
import { In } from 'typeorm';
import type { FindOptionsWhere } from 'typeorm';
import { TeamAccess, TeamArea, TeamRole, canAccessTeamArea, requiredTeamRole } from '@volt/contracts/modules/team/access';
import type {
    CreateTeamInput,
    UpdateTeamInput
} from '@volt/contracts/modules/team/http';
import { RbacErrors, TeamErrors } from '@volt/contracts/modules/team/errors';

const INVITE_CODE_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const INVITE_CODE_LENGTH = 5;

const generateCode = (): string => {
    let code = '';
    for(let i = 0; i < INVITE_CODE_LENGTH; i++){
        code += INVITE_CODE_CHARS[Math.floor(Math.random() * INVITE_CODE_CHARS.length)];
    }
    return code;
};

const normalizeInviteCode = (code: string): string => code.trim().toUpperCase();

class TeamService{
    async create(userId: string, input: CreateTeamInput): Promise<Team>{
        const { name, description } = input;

        const team = await Team.getRepository().manager.transaction(async (manager): Promise<Team> => {
            const createdTeam = await manager.save(manager.create(Team, {
                name,
                description,
                owner: userId
            }));

            await manager.save(manager.create(TeamMember, {
                user: userId,
                team: createdTeam.id,
                role: TeamRole.Owner,
                joinedAt: new Date()
            }));

            await addTeamToUser(userId, createdTeam.id, manager);

            return createdTeam;
        });

        eventBus.emit('team.created', {
            ownerId: userId,
            teamId: team.id
        });

        return this.getById(team.id);
    }

    async listUserTeams(userId: string): Promise<Team[]>{
        const memberships = await TeamMember.findBy({ user: userId });
        const memberTeamIds = [...new Set(memberships.map((membership) => membership.team))];

        const where: FindOptionsWhere<Team>[] = memberTeamIds.length === 0
            ? [{ owner: userId }]
            : [
                { id: In(memberTeamIds) },
                { owner: userId }
            ];

        return Team.find({
            where,
            relations: { ownerRef: true }
        });
    }

    // A team is answered with its owner, whom the app shows by name.
    async getById(teamId: string): Promise<Team>{
        const team = await Team.findOne({
            where: { id: teamId },
            relations: { ownerRef: true }
        });
        if(!team){
            throw TeamErrors.NotFound();
        }
        return team;
    }

    async updateById(teamId: string, data: UpdateTeamInput): Promise<Team>{
        await Object.assign(await this.getById(teamId), data).save();
        return this.getById(teamId);
    }

    async deleteById(teamId: string, userId: string): Promise<void>{
        const team = await Team.findOneBy({ id: teamId });
        if(!team){
            throw TeamErrors.NotFound();
        }
        await team.remove();
        eventBus.emit('team.deleted', {
            teamId,
            userId
        });
    }

    async setDefaultForNewUsers(teamId: string, enabled: boolean): Promise<{ defaultTeam: string | null; autoJoinNewMembers: boolean }>{
        const settings = await deploymentSettingsService.setDefaultTeam(enabled ? teamId : null, enabled);
        return {
            defaultTeam: settings.props.defaultTeam,
            autoJoinNewMembers: settings.props.autoJoinNewMembers
        };
    }

    async checkInvitePermission(teamId: string, userId: string): Promise<{ canInvite: boolean }>{
        return { canInvite: await this.#canManageInviteCodes(teamId, userId) };
    }

    async generateInviteCode(teamId: string, userId: string): Promise<Team>{
        await this.#assertCanManageInviteCodes(teamId, userId);

        let code = generateCode();
        let existing = await Team.findOneBy({ inviteCode: code });
        while(existing){
            code = generateCode();
            existing = await Team.findOneBy({ inviteCode: code });
        }

        await Team.update({ id: teamId }, { inviteCode: code });
        return this.getById(teamId);
    }

    async deleteInviteCode(teamId: string, userId: string): Promise<void>{
        await this.#assertCanManageInviteCodes(teamId, userId);
        await Team.update({ id: teamId }, { inviteCode: null });
    }

    // The user's role in the team, or null when they are not a member of it.
    async roleOf(teamId: string, userId: string): Promise<TeamRole | null>{
        const member = await TeamMember.findOne({
            where: {
                team: teamId,
                user: userId
            },
            select: {
                id: true,
                role: true
            }
        });

        return member?.role ?? null;
    }

    async leave(teamId: string, userId: string): Promise<void>{
        const team = await Team.findOneBy({ id: teamId });
        if(!team){
            throw TeamErrors.NotFound();
        }
        const member = await TeamMember.findOneBy({
            user: userId,
            team: teamId
        });
        if(!member){
            throw TeamErrors.UserNotAMember();
        }
        await teamMembershipService.removeMemberFromTeam(member.id, teamId);
    }

    async joinByCode(userId: string, code: string): Promise<{ teamId: string }>{
        const team = await Team.findOneBy({ inviteCode: normalizeInviteCode(code) });
        if(!team){
            throw TeamErrors.InviteCodeNotFound();
        }

        const existing = await TeamMember.findOneBy({
            team: team.id,
            user: userId
        });
        if(existing){
            throw TeamErrors.AlreadyMember();
        }

        // An invite code is shared openly, so it lets people in as members, never as owners.
        await teamMembershipService.addMemberToTeam(userId, team.id, TeamRole.Member);

        return {
            teamId: team.id
        };
    }

    async previewJoinByCode(userId: string, code: string): Promise<{
        teamId: string;
        teamName: string;
        ownerName: string;
        isAlreadyMember: boolean;
    }>{
        const team = await Team.findOne({
            where: { inviteCode: normalizeInviteCode(code) },
            relations: { ownerRef: true }
        });
        if(!team){
            throw TeamErrors.InviteCodeNotFound();
        }

        const existingMember = await TeamMember.findOneBy({
            team: team.id,
            user: userId
        });
        const ownerFirstName = team.ownerRef?.firstName?.trim() ?? '';
        const ownerLastName = team.ownerRef?.lastName?.trim() ?? '';
        const ownerName = `${ownerFirstName} ${ownerLastName}`.trim() || 'Team owner';

        return {
            teamId: team.id,
            teamName: team.name,
            ownerName,
            isAlreadyMember: Boolean(existingMember)
        };
    }

    // An invite code is an open invitation, so whoever may send invitations may manage it.
    async #canManageInviteCodes(teamId: string, userId: string): Promise<boolean>{
        return canAccessTeamArea(await this.roleOf(teamId, userId), TeamArea.TeamInvitation, TeamAccess.Write);
    }

    async #assertCanManageInviteCodes(teamId: string, userId: string): Promise<void>{
        if(!await this.#canManageInviteCodes(teamId, userId)){
            throw RbacErrors.InsufficientPermissions(requiredTeamRole(TeamArea.TeamInvitation, TeamAccess.Write));
        }
    }
}

export default new TeamService();
