import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import analysisService from '@modules/analysis/services/AnalysisService';

@DefineEventGroup('trajectory')
export default class TrajectoryEvents{
    @Event('deleted')
    async deleteTrajectoryAnalyses({ trajectoryId, teamId, userId }: EventMap['trajectory.deleted']){
        await analysisService.deleteAnalysesWhere({ trajectory: trajectoryId }, teamId, userId);
    }
}
