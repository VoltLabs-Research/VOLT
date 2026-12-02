import clusterTransferCoordinator from '@modules/cluster/services/transfer/ClusterTransferCoordinator';
import { PeriodicJobRunner } from '@shared/services/PeriodicJobRunner';

// Rebalancing is planned on the schedule only; a kick runs the transfers a request just queued.
export default new PeriodicJobRunner('ClusterTransferRunner', 30_000, async (jobLimit, scheduled) => {
    if (scheduled) {
        await clusterTransferCoordinator.planAutomaticRebalance();
    }
    await clusterTransferCoordinator.runPendingJobs(jobLimit);
});
