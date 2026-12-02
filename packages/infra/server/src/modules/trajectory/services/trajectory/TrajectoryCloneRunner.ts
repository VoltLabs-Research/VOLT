import trajectoryCloneCoordinator from '@modules/trajectory/services/TrajectoryCloneCoordinator';
import { PeriodicJobRunner } from '@shared/services/PeriodicJobRunner';

export default new PeriodicJobRunner('TrajectoryCloneRunner', 15_000, async (jobLimit) => {
    await trajectoryCloneCoordinator.runPendingJobs(jobLimit);
});
