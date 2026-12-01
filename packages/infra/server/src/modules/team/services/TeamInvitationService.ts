import { eventBus } from '@pollium/readable/events/EventBus';
import User from '@modules/auth/models/User';
import Team from '@modules/team/models/Team';
import TeamInvitation from '@modules/team/models/TeamInvitation';
import TeamMember from '@modules/team/models/TeamMember';
import { TeamInvitationStatus } from '@volt/contracts/modules/team/domain';
import { TeamRole } from '@volt/contracts/modules/team/access';
import teamMembershipService from '@modules/team/services/team/TeamMembershipService';
import { assertCanGrantTeamRole } from '@modules/team/services/team/team-role-grants';
import { paginate, type Page } from '@shared/persistence/paginate';
import type { Paginated } from '@pollium/readable/http/responses';
import crypto from 'crypto';
import type {
    SendTeamInvitationInput,
    TeamInvitationStatusInput,
    UpdateTeamInvitationInput
} from '@volt/contracts/modules/team/http';
import { TeamErrors, TeamInvitationErrors } from '@volt/contracts/modules/team/errors';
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
    async send(teamId: string, userId: string, actorRole: TeamRole, input: SendTeamInvitationInput): Promise<TeamInvitation>{
        const normalizedEmail = input.email.trim().toLowerCase();
        const role = input.role ?? TeamRole.Member;
        assertCanGrantTeamRole(actorRole, role);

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

        const invitation = await TeamInvitation.create({
            team: teamId,
            invitedBy: userId,
            invitedUser: user.id,
            email: normalizedEmail,
            token: crypto.randomBytes(32).toString('hex'),
            role,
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

    async listByTeamId(teamId: string, page: Page, status = TeamInvitationStatus.Pending): Promise<Paginated<TeamInvitation>>{
        const [invitations, total] = await TeamInvitation.findAndCount({
            where: {
                team: teamId,
                status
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

    async updateById(teamId: string, invitationId: string, actorRole: TeamRole, data: UpdateTeamInvitationInput): Promise<TeamInvitation>{
        const invitation = await this.#requireInvitation(teamId, invitationId);
        if(data.role !== undefined){
            assertCanGrantTeamRole(actorRole, data.role);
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
    ): Promise<void>{
        return input.status === 'accepted'
            ? this.accept(invitationId, userId, teamId)
            : this.reject(invitationId, userId, teamId);
    }

    async accept(invitationId: string, userId: string, teamId?: string): Promise<void>{
        const invitation = await this.#findPendingInvitation(invitationId, teamId);
        if(invitation.expiresAt < new Date()){
            throw TeamInvitationErrors.Expired();
        }
        assertInvitedUser(invitation, userId);

        // The invitee joins with the role they were invited with (Member unless the inviter chose one).
        await teamMembershipService.join(userId, invitation.team, invitation.role);
        await Object.assign(invitation, {
            status: TeamInvitationStatus.Accepted,
            acceptedAt: new Date()
        }).save();
    }

    async reject(invitationId: string, userId: string, teamId?: string): Promise<void>{
        const invitation = await this.#findPendingInvitation(invitationId, teamId);
        assertInvitedUser(invitation, userId);
        await Object.assign(invitation, { status: TeamInvitationStatus.Rejected }).save();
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
