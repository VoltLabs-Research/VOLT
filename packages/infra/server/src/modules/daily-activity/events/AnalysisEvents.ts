import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import { ActivityType } from '@volt/contracts/modules/daily-activity/domain';
import dailyActivityService from '@modules/daily-activity/services/DailyActivityService';

@DefineEventGroup('analysis')
export default class AnalysisEvents {
    @Event('deleted')
    async analysisDeleted({ teamId, userId, pluginDisplayName }: EventMap['analysis.deleted']) {
        await dailyActivityService.recordActivity(teamId, userId, ActivityType.AnalysisDeletion, `Deleted analysis "${pluginDisplayName}"`);
    }
}
