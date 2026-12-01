import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import { ActivityType } from '@volt/contracts/modules/daily-activity/domain';
import dailyActivityService from '@modules/daily-activity/services/DailyActivityService';

@DefineEventGroup('plugin')
export default class PluginEvents {
    @Event('execution.requested')
    async pluginExecutionRequested({ teamId, userId, pluginName, trajectoryName }: EventMap['plugin.execution.requested']) {
        await dailyActivityService.recordActivity(teamId, userId, ActivityType.AnalysisPerformed, `started analysis on ${pluginName} for trajectory ${trajectoryName}`);
    }
}
