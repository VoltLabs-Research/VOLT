import type {
    InvitationSentEventPayload,
    SecretKeyCreatedEventPayload,
    SecretKeyDeletedEventPayload,
    TeamCreatedEventPayload,
    TeamDeletedEventPayload,
    TeamMemberCreatedEventPayload,
    TeamMemberDeletedEventPayload,
    TeamMemberUpdatedEventPayload
} from '@modules/team/contracts/events';

declare global {
    interface EventMap {
        'team.created': TeamCreatedEventPayload;
        'team.deleted': TeamDeletedEventPayload;
        'team-member.created': TeamMemberCreatedEventPayload;
        'team-member.deleted': TeamMemberDeletedEventPayload;
        'team-member.updated': TeamMemberUpdatedEventPayload;
        'secret-key.created': SecretKeyCreatedEventPayload;
        'secret-key.deleted': SecretKeyDeletedEventPayload;
        'invitation.sent': InvitationSentEventPayload;
    }
}
