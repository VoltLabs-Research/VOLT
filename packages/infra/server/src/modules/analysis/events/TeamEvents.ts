import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import analysisService from '@modules/analysis/services/AnalysisService';

@DefineEventGroup('team')
export default class TeamEvents{
    @Event('deleted')
    async deleteTeamAnalyses({ teamId, userId }: EventMap['team.deleted']){
        await analysisService.deleteAnalysesWhere({ team: teamId }, teamId, userId);
    }
}
