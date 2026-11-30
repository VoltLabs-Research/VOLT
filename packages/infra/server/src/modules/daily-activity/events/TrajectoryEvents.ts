import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import { ActivityType } from '@volt/contracts/modules/daily-activity/domain';
import dailyActivityService from '@modules/daily-activity/services/DailyActivityService';

@DefineEventGroup('trajectory')
export default class TrajectoryEvents {
    @Event('created')
    async trajectoryCreated({ teamId, userId, trajectoryName }: EventMap['trajectory.created']) {
        await dailyActivityService.recordActivity(teamId, userId, ActivityType.TrajectoryUpload, `Uploaded trajectory "${trajectoryName}"`);
    }

    @Event('deleted')
    async trajectoryDeleted({ teamId, userId, trajectoryName }: EventMap['trajectory.deleted']) {
        await dailyActivityService.recordActivity(teamId, userId, ActivityType.TrajectoryDeletion, `Deleted trajectory "${trajectoryName}"`);
    }
}
