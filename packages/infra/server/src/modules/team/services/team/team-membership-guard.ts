import TeamMember from '@modules/team/models/TeamMember';
import type TeamRole from '@modules/team/models/TeamRole';
import { TeamErrors } from '@volt/contracts/modules/team/errors';


export const isTeamMember = async (teamId: string, userId?: string | null): Promise<boolean> => {
    if (!userId) return false;

    return TeamMember.existsBy({
        team: teamId,
        user: userId
    });
};

export const assertTeamMembership = async (teamId: string, userId?: string | null): Promise<void> => {
    if (!await isTeamMember(teamId, userId)) {
        throw TeamErrors.MembershipForbidden();
    }
};

export const requireTeamMembership = async (
    teamId: string,
    userId?: string | null
): Promise<TeamMember & { roleRef?: TeamRole | null }> => {
    if (!userId) throw TeamErrors.MembershipForbidden();

    const member = await TeamMember.findOne({
        where: {
            user: userId,
            team: teamId
        },
        relations: { roleRef: true }
    });

    if (!member) throw TeamErrors.MembershipForbidden();

    return member;
};

