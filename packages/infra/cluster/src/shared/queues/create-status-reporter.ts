import { logger } from '@shared/logger';
import { errorMessage } from '@shared/utilities/error-message';
import type { JobLifecycleStatus } from '@shared/queues/with-job-lifecycle';
import type { DaemonJobIdentity } from '@volt/contracts/modules/cluster/daemon-events';

interface LifecycleReports<P> {
    started: (payload: P) => Promise<void>;
    completed: (payload: P) => Promise<void>;
}

export const createLifecycleStatusReporter = <P extends DaemonJobIdentity>(
    reports: LifecycleReports<P>,
    kind: string
) => (payload: P) => (status: JobLifecycleStatus): void => {
    reports[status](payload).catch((err: unknown) => {
        logger.error(
            {
                err,
                jobId: payload.jobId,
                status,
                trajectoryId: payload.trajectoryId
            },
            `Failed to report ${kind} job ${status} status: ${errorMessage(err)}`
        );
    });
};
