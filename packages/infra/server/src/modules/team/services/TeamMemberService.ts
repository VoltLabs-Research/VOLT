import eventBus from '@shared/events/PostgresEventBus';
import { ErrorCodes } from '@core/constants/error-codes';
import TeamMember from '@modules/team/models/TeamMember';
import TeamRole from '@modules/team/models/TeamRole';
import teamRoomPresenceService from '@modules/team/services/team-member/TeamRoomPresenceService';
import teamMembershipService from '@modules/team/services/team/TeamMembershipService';
import ApplicationError from '@shared/errors/ApplicationError';
import { resolvePublicFileUrl } from '@shared/services/FilesystemStorageService';
import type { IMemberContentCounter } from '@shared/contracts/types/IMemberContentCounter';
import { paginate, type Page } from '@shared/persistence/paginate';
import analysisMemberContentCounter from '@modules/analysis/services/AnalysisMemberContentCounter';
import trajectoryMemberContentCounter from '@modules/trajectory/services/TrajectoryMemberContentCounter';
import whiteboardMemberContentCounter from '@modules/whiteboards/services/WhiteboardMemberContentCounter';
import type { UpdateTeamMemberInput } from '@volt/contracts/modules/team/http';

export const TEAM_MEMBER_PAGE = {
    defaultLimit: 100,
    maxLimit: 500
};

const buildContentCounters = (): IMemberContentCounter[] => [
    trajectoryMemberContentCounter,
    analysisMemberContentCounter,
    whiteboardMemberContentCounter
];

class TeamMemberService{
    #contentCounters: IMemberContentCounter[] = buildContentCounters();

    async listByTeamId(teamId: string, page: Page){
        const [members, total] = await TeamMember.findAndCount({
            where: { team: teamId },
            skip: page.offset,
            take: page.limit,
            relations: {
                roleRef: true,
                userRef: true
            }
        });

        const userIds = members.map((member) => member.user);

        const [countResults, onlineUserIds] = await Promise.all([
            Promise.all(this.#contentCounters.map((counter) => counter.countForTeamMembers(teamId, userIds))),
            teamRoomPresenceService.getOnlineUserIds(teamId)
        ]);

        const countsByMetric = new Map(countResults.map((result) => [result.key, result.counts]));
        const onlineUserIdSet = new Set(onlineUserIds);

        const data = members.map((member) => {
            const { roleRef, userRef } = member;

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
                role: !roleRef
                    ? member.role
                    : {
                        _id: roleRef.id,
                        name: roleRef.name,
                        permissions: roleRef.permissions ?? [],
                        isSystem: roleRef.isSystem
                    },
                joinedAt: member.joinedAt,
                createdAt: member.createdAt,
                updatedAt: member.updatedAt,
                trajectoriesCount: countsByMetric.get('trajectoriesCount')?.get(member.user) || 0,
                analysesCount: countsByMetric.get('analysesCount')?.get(member.user) || 0,
                whiteboardsCount: countsByMetric.get('whiteboardsCount')?.get(member.user) || 0
            };
        });

        return paginate([data, total], page);
    }

    // A member, and the role they are given, are reached only through the team they belong to.
    async getById(teamId: string, teamMemberId: string): Promise<TeamMember>{
        const member = await TeamMember.findOneBy({
            id: teamMemberId,
            team: teamId
        });
        if(!member){
            throw ApplicationError.notFound(ErrorCodes.TEAM_MEMBER_NOT_FOUND, 'TeamMember not found');
        }
        return member;
    }

    async updateById(teamId: string, teamMemberId: string, data: UpdateTeamMemberInput): Promise<TeamMember>{
        const member = await this.getById(teamId, teamMemberId);
        if(data.role !== undefined && !await TeamRole.existsBy({
            id: data.role,
            team: teamId
        })){
            throw ApplicationError.notFound(ErrorCodes.TEAM_ROLE_NOT_FOUND, 'Team role not found');
        }
        return Object.assign(member, data).save();
    }

    async deleteById(teamId: string, teamMemberId: string): Promise<void>{
        await this.getById(teamId, teamMemberId);
        await teamMembershipService.removeMemberFromTeam(teamMemberId, teamId);
        await eventBus.emit('team-member.deleted', {
            teamMemberId,
            teamId
        });
    }
}

export default new TeamMemberService();
