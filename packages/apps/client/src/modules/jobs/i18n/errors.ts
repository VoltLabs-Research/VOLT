import { copyFor } from '@pollium/readable-react/errors/copy';
import { baseCodeOf } from '@pollium/readable-contracts/errors';
import { DaemonJobErrors } from '@volt/contracts/modules/cluster/daemon-errors';

const daemonJobCopy = copyFor(DaemonJobErrors, {
    WorkerStopped: 'The cluster stopped twice while running this job, so it was not tried again'
});

/**
 * A job's error is a code its cluster names when it failed the job itself, or what the work threw,
 * which is shown as it is.
 */
export const describeJobError = (error: string): string =>
    baseCodeOf(error) in daemonJobCopy.codes ? daemonJobCopy(new Error(error)) ?? error : error;
