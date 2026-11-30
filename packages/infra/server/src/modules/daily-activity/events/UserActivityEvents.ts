import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import dailyActivityService from '@modules/daily-activity/services/DailyActivityService';
import logger from '@shared/logger';

@DefineEventGroup('user-activity')
export default class UserActivityEvents {
    @Event('recorded')
    async userActivityRecorded({ teamId, userId, minutes }: EventMap['user-activity.recorded']) {
        try {
            await dailyActivityService.recordOnlineMinutes(teamId, userId, minutes);
        } catch (error) {
            logger.error(error, `[DailyActivityEvents] Failed to update activity for user ${userId}`);
        }
    }
}
