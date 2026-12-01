import type { ErrorCode } from '@pollium/readable-contracts/errors';
import type { DaemonJobErrors } from '@volt/contracts/modules/cluster/daemon-errors';
import type { QueueJob, QueueJobState } from '@shared/queues/queue-job-model';
import type { JsonObject } from '@shared/contracts/types/json';

export const TERMINAL_JOB_RETENTION_MS = 86_400_000;

// The reason recorded for a job taken back from its worker a second time.
export const WORKER_STOPPED: ErrorCode<typeof DaemonJobErrors> = 'DaemonJob::WorkerStopped';

export interface EnqueueRequest {
    queue: string;
    jobKey: string;
    payload: JsonObject;
    maxAttempts: number;
    backoffType: string | null;
    backoffDelayMs: number | null;
}

// A job that failed for good, as its queue's failure handler hears of it.
export interface FailedQueueJob {
    queue: string;
    payload: JsonObject;
    reason: string;
}

export interface ReclaimedJobs {
    requeued: number;
    // Taken back a second time, and failed: no worker is left to say so.
    failed: FailedQueueJob[];
}

export interface QueueJobCounts {
    waiting: number;
    active: number;
    delayed: number;
    completed: number;
    failed: number;
}

export interface LiveQueueJobRef {
    jobKey: string;
    state: Extract<QueueJobState, 'waiting' | 'delayed' | 'active'>;
}

export const emptyQueueJobCounts = (): QueueJobCounts => ({
    waiting: 0,
    active: 0,
    delayed: 0,
    completed: 0,
    failed: 0
});

export interface QueueJobStore {
    insertJob(request: EnqueueRequest): Promise<boolean>;
    insertJobs(queue: string, requests: EnqueueRequest[]): Promise<number>;
    deleteTerminalJob(queue: string, jobKey: string): Promise<void>;
    isJobLive(queue: string, jobKey: string): Promise<boolean>;
    claimNextJob(queue: string, workerId: string, leaseDurationMs: number): Promise<QueueJob | null>;
    renewLease(jobId: string, workerId: string, leaseDurationMs: number): Promise<boolean>;
    completeJob(jobId: string): Promise<void>;
    failJob(jobId: string, reason: string): Promise<QueueJobState>;
    deferJob(jobId: string, runAt: Date): Promise<void>;
    reclaimStalledJobs(): Promise<ReclaimedJobs>;
    // Takes back at once the leases of worker processes that are gone; `processId` is the caller's.
    reclaimOrphanedJobs(processId: string): Promise<ReclaimedJobs>;
    // Shows the other processes on the queue that `processId` is alive, for as long as it runs.
    holdWorkerPresence(processId: string): Promise<void>;
    releaseWorkerPresence(): Promise<void>;
    purgeExpiredTerminalJobs(): Promise<number>;
    retryFailedJobByKey(jobKey: string): Promise<boolean>;
    removeJobByKey(jobKey: string): Promise<boolean>;
    discardJob(jobId: string): Promise<void>;
    // Deletes every row, in any state and any queue, whose payload belongs to the trajectory.
    removeJobsByTrajectory(trajectoryId: string): Promise<number>;
    findLiveJob(queue: string, jobKey: string): Promise<QueueJob | null>;
    listLiveJobsByKeyPrefix(queue: string, jobKeyPrefix: string): Promise<LiveQueueJobRef[]>;
    countJobsByState(queue: string): Promise<QueueJobCounts>;
}
