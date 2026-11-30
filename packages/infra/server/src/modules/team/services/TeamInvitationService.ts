import { eventBus } from '@pollium/readable/events/EventBus';
import { SystemRoleNames } from '@core/constants/system-roles';
import User from '@modules/auth/models/User';
import Team from '@modules/team/models/Team';
import TeamInvitation from '@modules/team/models/TeamInvitation';
import TeamMember from '@modules/team/models/TeamMember';
import TeamRole from '@modules/team/models/TeamRole';
import { TeamInvitationStatus } from '@volt/contracts/modules/team/domain';
import { addTeamToUser } from '@modules/team/services/team/user-team-links';
import { paginate, type Page } from '@shared/persistence/paginate';
import type { Paginated } from '@pollium/readable/http/responses';
import crypto from 'crypto';
import type {
    SendTeamInvitationInput,
    TeamInvitationStatusInput,
    UpdateTeamInvitationInput
} from '@volt/contracts/modules/team/http';
import { TeamErrors, TeamInvitationErrors, TeamRoleErrors } from '@volt/contracts/modules/team/errors';
import { UserErrors } from '@volt/contracts/modules/auth/errors';

export const TEAM_INVITATION_PAGE = {
    defaultLimit: 10,
    maxLimit: 500
};
const INVITATION_TTL_MS = 24 * 60 * 60 * 1000;

const assertInvitedUser = (invitation: TeamInvitation, userId: string): void => {
    if(invitation.invitedUser !== userId){
        throw TeamInvitationErrors.InvalidUser();
    }
};

class TeamInvitationService{
    async send(teamId: string, userId: string, input: SendTeamInvitationInput): Promise<TeamInvitation>{
        const normalizedEmail = input.email.trim().toLowerCase();

        const team = await Team.findOneBy({ id: teamId });
        if(!team){
            throw TeamErrors.NotFound();
        }

        const user = await User.findOneBy({ email: normalizedEmail });
        if(!user){
            throw UserErrors.NotFound();
        }

        const isMember = await TeamMember.findOneBy({
            team: teamId,
            user: user.id
        });
        if(isMember){
            throw TeamInvitationErrors.UserAlreadyMember();
        }

        const existingInvitation = await TeamInvitation.findOneBy({
            team: teamId,
            email: normalizedEmail,
            status: TeamInvitationStatus.Pending
        });
        if(existingInvitation){
            throw TeamInvitationErrors.AlreadySent();
        }

        const role = input.roleId
            ? await TeamRole.findOneBy({
                id: input.roleId,
                team: teamId
            })
            : await TeamRole.findOneBy({
                name: 'Member',
                team: teamId
            });
        if(!role){
            throw TeamRoleErrors.NotFound();
        }

        const invitation = await TeamInvitation.create({
            team: teamId,
            invitedBy: userId,
            invitedUser: user.id,
            email: normalizedEmail,
            token: crypto.randomBytes(32).toString('hex'),
            role: role.id,
            expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
            status: TeamInvitationStatus.Pending
        }).save();

        eventBus.emit('invitation.sent', {
            invitationId: invitation.id,
            teamName: team.name,
            invitedUserId: invitation.invitedUser ?? ''
        });

        return invitation;
    }

    async listByTeamId(teamId: string, page: Page): Promise<Paginated<TeamInvitation>>{
        const [invitations, total] = await TeamInvitation.findAndCount({
            where: {
                team: teamId,
                status: TeamInvitationStatus.Pending
            },
            relations: { invitedUserRef: true },
            skip: page.offset,
            take: page.limit
        });

        return paginate([invitations, total], page);
    }

    async deleteById(teamId: string, invitationId: string): Promise<void>{
        const invitation = await this.#requireInvitation(teamId, invitationId);
        await invitation.remove();
    }

    async updateById(teamId: string, invitationId: string, data: UpdateTeamInvitationInput): Promise<TeamInvitation>{
        const invitation = await this.#requireInvitation(teamId, invitationId);
        if(data.role !== undefined && !await TeamRole.existsBy({
            id: data.role,
            team: teamId
        })){
            throw TeamRoleErrors.NotFound();
        }
        return Object.assign(invitation, data as Partial<TeamInvitation>).save();
    }

    async #requireInvitation(teamId: string, invitationId: string): Promise<TeamInvitation>{
        const invitation = await TeamInvitation.findOneBy({
            id: invitationId,
            team: teamId
        });
        if(!invitation){
            throw TeamInvitationErrors.NotFound();
        }
        return invitation;
    }

    async getByIdPublic(invitationId: string): Promise<Record<string, unknown>>{
        const invitation = await TeamInvitation.findOne({
            where: { id: invitationId },
            relations: {
                invitedByRef: true,
                teamRef: true
            }
        });
        if(!invitation){
            throw TeamInvitationErrors.NotFound();
        }

        const { invitedByRef, teamRef } = invitation;

        return {
            ...invitation.toJSON(),
            invitedBy: !invitedByRef
                ? invitation.invitedBy
                : {
                    _id: invitedByRef.id,
                    firstName: invitedByRef.firstName,
                    lastName: invitedByRef.lastName
                },
            team: !teamRef
                ? invitation.team
                : {
                    _id: teamRef.id,
                    name: teamRef.name
                }
        };
    }

    async updateStatus(
        invitationId: string,
        userId: string,
        input: TeamInvitationStatusInput,
        teamId?: string
    ): Promise<{ message: string }>{
        return input.status === 'accepted'
            ? this.accept(invitationId, userId, teamId)
            : this.reject(invitationId, userId, teamId);
    }

    async accept(invitationId: string, userId: string, teamId?: string): Promise<{ message: string }>{
        const invitation = await this.#findPendingInvitation(invitationId, teamId);
        if(invitation.expiresAt < new Date()){
            throw TeamInvitationErrors.Expired();
        }
        assertInvitedUser(invitation, userId);

        const ownerRole = await TeamRole.findOneBy({
            name: SystemRoleNames.OWNER,
            team: invitation.team
        });
        if(!ownerRole){
            throw TeamRoleErrors.NotFound();
        }

        await TeamMember.create({
            team: invitation.team,
            user: userId,
            role: ownerRole.id,
            joinedAt: new Date()
        }).save();
        await addTeamToUser(userId, invitation.team);
        await Object.assign(invitation, {
            status: TeamInvitationStatus.Accepted,
            acceptedAt: new Date()
        }).save();

        return { message: 'Invitation accepted successfully' };
    }

    async reject(invitationId: string, userId: string, teamId?: string): Promise<{ message: string }>{
        const invitation = await this.#findPendingInvitation(invitationId, teamId);
        assertInvitedUser(invitation, userId);
        await Object.assign(invitation, { status: TeamInvitationStatus.Rejected }).save();

        return { message: 'Invitation rejected successfully' };
    }

    async #findPendingInvitation(invitationId: string, teamId?: string): Promise<TeamInvitation>{
        const invitation = await TeamInvitation.findOneBy(teamId === undefined
            ? { id: invitationId }
            : {
                id: invitationId,
                team: teamId
            });
        if(!invitation){
            throw TeamInvitationErrors.NotFound();
        }
        if(invitation.status !== TeamInvitationStatus.Pending){
            throw TeamInvitationErrors.AlreadyProcessed();
        }

        return invitation;
    }
}

export default new TeamInvitationService();
