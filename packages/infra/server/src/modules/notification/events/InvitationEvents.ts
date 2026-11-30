import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import notificationService from '@modules/notification/services/NotificationService';

@DefineEventGroup('invitation')
export default class InvitationEvents {
    @Event('sent')
    async notifyInvitedUser({ teamName, invitedUserId, invitationId }: EventMap['invitation.sent']) {
        await notificationService.create({
            recipient: invitedUserId,
            title: 'Team Invitation',
            content: `You have been invited to join the team "${teamName}"`,
            link: `/team-invitation/${invitationId}`
        });
    }
}
