import type { TeamRole } from '@volt/contracts/modules/team/access';

export interface TeamCreatedEventPayload{
    teamId: string;
    ownerId: string;
}

export interface TeamDeletedEventPayload{
    teamId: string;
    userId?: string;
}

export interface TeamMemberCreatedEventPayload{
    teamMemberId: string;
    teamId: string;
    userId: string;
}

export interface TeamMemberDeletedEventPayload{
    teamMemberId: string;
    teamId: string;
}

export interface TeamMemberUpdatedEventPayload{
    teamMemberId: string;
    teamId: string;
    userId: string;
    role: TeamRole;
}

export interface SecretKeyCreatedEventPayload{
    secretKeyId: string;
    teamId: string;
    name: string;
    userId: string;
}

export interface SecretKeyDeletedEventPayload{
    secretKeyId: string;
    teamId: string;
    userId: string;
    secretKeyName: string;
}

export interface InvitationSentEventPayload{
    teamName: string;
    invitedUserId: string;
    invitationId: string;
}
