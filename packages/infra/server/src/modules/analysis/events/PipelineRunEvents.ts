import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import analysisService from '@modules/analysis/services/AnalysisService';

@DefineEventGroup('pipelineRun')
export default class PipelineRunEvents{
    @Event('deleted')
    async deletePipelineRunAnalyses({ pipelineRunId, teamId, userId }: EventMap['pipelineRun.deleted']){
        await analysisService.deleteAnalysesWhere({ pipelineRunId }, teamId, userId);
    }
}
