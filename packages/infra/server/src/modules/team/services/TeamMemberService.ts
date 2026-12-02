import { eventBus } from '@pollium/readable/events/EventBus';
import TeamMember from '@modules/team/models/TeamMember';
import teamRoomPresenceService from '@modules/team/services/team-member/TeamRoomPresenceService';
import teamMembershipService from '@modules/team/services/team/TeamMembershipService';
import { resolvePublicFileUrl } from '@shared/services/FilesystemStorageService';
import { paginate, type Page } from '@shared/persistence/paginate';
import Analysis from '@modules/analysis/models/Analysis';
import Trajectory from '@modules/trajectory/models/Trajectory';
import Whiteboard from '@modules/whiteboards/models/Whiteboard';
import type { ObjectLiteral, Repository } from 'typeorm';
import type { UpdateTeamMemberInput } from '@volt/contracts/modules/team/http';
import { TeamErrors, TeamMemberErrors } from '@volt/contracts/modules/team/errors';
import { TeamRole } from '@volt/contracts/modules/team/access';
import { assertCanGrantTeamRole, assertCanManageTeamMember } from '@modules/team/services/team/team-role-grants';

export const TEAM_MEMBER_PAGE = {
    defaultLimit: 100,
    maxLimit: 500
};

// How many rows of a team's content each member created.
const countByCreator = async <Entity extends ObjectLiteral>(
    repository: Repository<Entity>,
    teamId: string,
    userIds: string[]
): Promise<Map<string, number>> => {
    if(userIds.length === 0){
        return new Map();
    }

    const rows = await repository.createQueryBuilder('content')
        .select('content.createdBy', 'createdBy')
        .addSelect('COUNT(content.id)', 'count')
        .where('content.team = :teamId', { teamId })
        .andWhere('content.createdBy IN (:...userIds)', { userIds })
        .groupBy('content.createdBy')
        .getRawMany<{ createdBy: string; count: string | number }>();

    return new Map(rows.map((row) => [row.createdBy, Number(row.count)]));
};

class TeamMemberService{

    async listByTeamId(teamId: string, page: Page){
        const [members, total] = await TeamMember.findAndCount({
            where: { team: teamId },
            skip: page.offset,
            take: page.limit,
            relations: { userRef: true }
        });

        const userIds = members.map((member) => member.user);

        const [trajectoryCounts, analysisCounts, whiteboardCounts, onlineUserIds] = await Promise.all([
            countByCreator(Trajectory.getRepository(), teamId, userIds),
            countByCreator(Analysis.getRepository(), teamId, userIds),
            countByCreator(Whiteboard.getRepository(), teamId, userIds),
            teamRoomPresenceService.getOnlineUserIds(teamId)
        ]);

        const onlineUserIdSet = new Set(onlineUserIds);

        const data = members.map((member) => {
            const { userRef } = member;

            return {
                _id: member.id,
                team: member.team,
                user: !userRef
                    ? member.user
                    : {
                        _id: userRef.id,
                        email: userRef.email,
                        avatar: resolvePublicFileUrl(userRef.avatar) ?? userRef.avatar,
                        firstName: userRef.firstName,
                        lastName: userRef.lastName,
                        createdAt: userRef.createdAt,
                        isOnline: onlineUserIdSet.has(member.user),
                        lastSeenAt: userRef.lastSeenAt
                    },
                role: member.role,
                joinedAt: member.joinedAt,
                createdAt: member.createdAt,
                updatedAt: member.updatedAt,
                trajectoriesCount: trajectoryCounts.get(member.user) ?? 0,
                analysesCount: analysisCounts.get(member.user) ?? 0,
                whiteboardsCount: whiteboardCounts.get(member.user) ?? 0
            };
        });

        return paginate([data, total], page);
    }

    // A member is reached only through the team they belong to.
    async getById(teamId: string, teamMemberId: string): Promise<TeamMember>{
        const member = await TeamMember.findOneBy({
            id: teamMemberId,
            team: teamId
        });
        if(!member){
            throw TeamMemberErrors.NotFound();
        }
        return member;
    }

    async updateById(teamId: string, teamMemberId: string, actorRole: TeamRole, data: UpdateTeamMemberInput): Promise<TeamMember>{
        const member = await this.getById(teamId, teamMemberId);
        assertCanManageTeamMember(actorRole, member.role);
        assertCanGrantTeamRole(actorRole, data.role);

        if(member.role === TeamRole.Owner && data.role !== TeamRole.Owner){
            const owners = await TeamMember.countBy({
                team: teamId,
                role: TeamRole.Owner
            });
            if(owners <= 1){
                throw TeamErrors.LastOwner();
            }
        }

        const updated = await Object.assign(member, { role: data.role }).save();
        // The member's own tabs ask for their role again, so what they may do follows at once.
        eventBus.emit('team-member.updated', {
            teamMemberId,
            teamId,
            userId: updated.user,
            role: updated.role
        });
        return updated;
    }

    async deleteById(teamId: string, teamMemberId: string, actorRole: TeamRole): Promise<void>{
        const teamMember = await this.getById(teamId, teamMemberId);
        assertCanManageTeamMember(actorRole, teamMember.role);
        await teamMembershipService.removeMemberFromTeam(teamMemberId, teamId);
        eventBus.emit('team-member.deleted', {
            teamMemberId,
            teamId
        });
    }
}

export default new TeamMemberService();
