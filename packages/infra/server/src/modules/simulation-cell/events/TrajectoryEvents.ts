import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import SimulationCell from '@modules/simulation-cell/models/SimulationCell';

@DefineEventGroup('trajectory')
export default class TrajectoryEvents{
    @Event('deleted')
    async deleteTrajectorySimulationCells({ trajectoryId }: EventMap['trajectory.deleted']){
        await SimulationCell.delete({ trajectory: trajectoryId });
    }
}
