import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import Notification from '@modules/notification/models/Notification';
import { TEAM_ONBOARDING_LINK } from '@modules/notification/events/UserEvents';

@DefineEventGroup('team')
export default class TeamEvents {
    // "Create your first team" is untrue once the user made one; the desktop app makes it, and the
    // cluster, right after the account, so a new install opened on that advice.
    @Event('created')
    async retireTeamOnboarding({ ownerId }: EventMap['team.created']) {
        await Notification.delete({
            recipient: ownerId,
            link: TEAM_ONBOARDING_LINK
        });
    }
}
