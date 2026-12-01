import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import Notification from '@modules/notification/models/Notification';
import { TEAM_ONBOARDING_LINK } from '@modules/notification/events/UserEvents';

@DefineEventGroup('team-member')
export default class TeamMemberEvents {
    // A user who joins someone else's team has one as surely as one who made theirs.
    @Event('created')
    async retireTeamOnboarding({ userId }: EventMap['team-member.created']) {
        await Notification.delete({
            recipient: userId,
            link: TEAM_ONBOARDING_LINK
        });
    }
}
