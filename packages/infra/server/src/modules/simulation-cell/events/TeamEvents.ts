import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import SimulationCell from '@modules/simulation-cell/models/SimulationCell';

@DefineEventGroup('team')
export default class TeamEvents{
    @Event('deleted')
    async deleteTeamSimulationCells({ teamId }: EventMap['team.deleted']){
        await SimulationCell.delete({ team: teamId });
    }
}
