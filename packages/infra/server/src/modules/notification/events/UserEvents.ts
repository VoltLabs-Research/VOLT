import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import Notification from '@modules/notification/models/Notification';
import notificationService from '@modules/notification/services/NotificationService';
import deploymentSettingsService from '@modules/system/services/DeploymentSettingsService';

// Where the notification that asks a new user to make a team leads; it is taken back once they have one.
export const TEAM_ONBOARDING_LINK = '/onboarding';

@DefineEventGroup('user')
export default class UserEvents {
    @Event('created')
    async welcomeUser({ id, firstName }: EventMap['user.created']) {
        const capitalizedFirstName = firstName.charAt(0).toUpperCase() + firstName.slice(1);

        await notificationService.create({
            recipient: id,
            title: 'Welcome to the platform!',
            content: `We're excited to have you, ${capitalizedFirstName}. You can start by exploring your dashboard and uploading your first trajectory.`,
            link: '/dashboard'
        });
    }

    @Event('created')
    async onboardTeam({ id, firstName }: EventMap['user.created']) {
        const settings = await deploymentSettingsService.getSettings();
        if (settings.props.autoJoinNewMembers && settings.props.defaultTeam) return;

        await notificationService.create({
            recipient: id,
            title: 'Create your first team',
            content: `Hi ${firstName}, get started by creating your first team and connecting a cluster.`,
            link: TEAM_ONBOARDING_LINK
        });
    }

    @Event('deleted')
    async deleteUserNotifications({ userId }: EventMap['user.deleted']) {
        await Notification.delete({ recipient: userId });
    }
}
