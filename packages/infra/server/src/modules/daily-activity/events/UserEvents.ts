import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import DailyActivity from '@modules/daily-activity/models/DailyActivity';

@DefineEventGroup('user')
export default class UserEvents {
    @Event('deleted')
    async deleteUserActivity({ userId }: EventMap['user.deleted']) {
        await DailyActivity.delete({ user: userId });
    }
}
