import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import { ActivityType } from '@volt/contracts/modules/daily-activity/domain';
import dailyActivityService from '@modules/daily-activity/services/DailyActivityService';

@DefineEventGroup('whiteboard')
export default class WhiteboardEvents {
    @Event('created')
    async whiteboardCreated({ teamId, userId, whiteboardTitle }: EventMap['whiteboard.created']) {
        await dailyActivityService.recordActivity(teamId, userId, ActivityType.WhiteboardCreation, `Created whiteboard "${whiteboardTitle}"`);
    }

    @Event('deleted')
    async whiteboardDeleted({ teamId, userId, whiteboardTitle }: EventMap['whiteboard.deleted']) {
        await dailyActivityService.recordActivity(teamId, userId, ActivityType.WhiteboardDeletion, `Deleted whiteboard "${whiteboardTitle}"`);
    }
}
