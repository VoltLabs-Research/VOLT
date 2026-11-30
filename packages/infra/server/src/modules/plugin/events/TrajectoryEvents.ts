import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import PipelineRunEntity from '@modules/plugin/models/PipelineRun';

@DefineEventGroup('trajectory')
export default class TrajectoryEvents {
    @Event('deleted')
    async deleteTrajectoryPipelineRuns({ trajectoryId }: EventMap['trajectory.deleted']) {
        await PipelineRunEntity.delete({ trajectory: trajectoryId });
    }
}
