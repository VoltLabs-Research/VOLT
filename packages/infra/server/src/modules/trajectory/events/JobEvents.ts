import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import { eventBus } from '@pollium/readable/events/EventBus';
import Trajectory from '@modules/trajectory/models/Trajectory';
import { JobStatus } from '@volt/contracts/modules/jobs/domain';
import { TrajectoryStatus } from '@shared/contracts/types/Trajectory';

const TRAJECTORY_LIFECYCLE_QUEUE_TYPES = new Set([
    'trajectory_glb_conversion',
    'trajectory_clone'
]);

@DefineEventGroup('job')
export default class JobEvents {
    @Event('status.changed')
    async syncStatusFromJob({ status, queueType, teamId, trajectoryId }: EventMap['job.status.changed']) {
        if (!trajectoryId) return;
        if (!TRAJECTORY_LIFECYCLE_QUEUE_TYPES.has(queueType)) return;

        if (status === JobStatus.Running) {
            const trajectory = await Trajectory.findOneBy({ id: trajectoryId });
            const currentStatus = trajectory?.status;
            const canTransition =
                currentStatus === TrajectoryStatus.WaitingForProcess ||
                currentStatus === TrajectoryStatus.Queued;

            if (trajectory && canTransition) {
                await Object.assign(trajectory, { status: TrajectoryStatus.Processing }).save();

                eventBus.emit('trajectory.updated', {
                    trajectoryId,
                    teamId,
                    updates: { status: TrajectoryStatus.Processing },
                    updatedAt: new Date()
                });
            }
        }
    }
}
