import { randomUUID } from 'node:crypto';
import { singleton } from '@shared/utilities/singleton';
import { ANALYSIS_QUEUE_NAME, ARTIFACT_UPLOAD_QUEUE_NAME, PIPELINE_QUEUE_NAME, PLUGIN_WARMUP_QUEUE_NAME, TRAJECTORY_FRAME_PROCESSING_QUEUE_NAME, TRAJECTORY_GLB_QUEUE_NAME, TRAJECTORY_RASTER_QUEUE_NAME } from '@core/constants/queue-names';
import { logger } from '@shared/logger';
import { QueueWorker } from '@shared/queues/QueueWorker';
import { getQueueNotifier } from '@shared/queues/QueueNotifier';
import { readPositiveIntegerEnv } from '@shared/utilities/env';
import { getQueueJobStore } from '@shared/queues/queue-job-store';
import { getJobCancellationRegistry, throwIfJobCancelled } from '@shared/queues/job-cancellation';
import type { EnqueueRequest, FailedQueueJob, QueueJobCounts } from '@shared/queues/queue-job-store-contract';
import type { QueueJobHandle } from '@shared/queues/queue-job-handle';
import type { JsonObject } from '@shared/contracts/types/json';

interface CreateWorkerOptions {
    concurrency?: number;
}

export interface QueuePayload {
    jobId?: string;
}

// A purged trajectory takes no new jobs: whatever is still running for it must not queue follow-ups.
const belongsToPurgedTrajectory = (payload: QueuePayload): boolean => {
    const trajectoryId = (payload as { trajectoryId?: unknown }).trajectoryId;
    return typeof trajectoryId === 'string'
        && getJobCancellationRegistry().isTrajectoryPurged(trajectoryId);
};

interface EnqueueBackoff {
    type: string;
    delay: number;
}

interface EnqueueOptions {
    preserveExistingJob?: boolean;
    attempts?: number;
    backoff?: EnqueueBackoff;
}

// Tells whoever owns a job that it failed for good, with the reason the queue recorded.
export type QueueFailureHandler<T extends QueuePayload> = (payload: T, reason: string) => Promise<void>;

const KNOWN_QUEUE_NAMES = [
    ANALYSIS_QUEUE_NAME,
    PIPELINE_QUEUE_NAME,
    ARTIFACT_UPLOAD_QUEUE_NAME,
    PLUGIN_WARMUP_QUEUE_NAME,
    TRAJECTORY_RASTER_QUEUE_NAME,
    TRAJECTORY_GLB_QUEUE_NAME,
    TRAJECTORY_FRAME_PROCESSING_QUEUE_NAME
] as const;

const KNOWN_QUEUE_NAME_SET = new Set<string>(KNOWN_QUEUE_NAMES);

const WORKER_LEASE_DURATION_MS = readPositiveIntegerEnv('QUEUE_WORKER_LOCK_DURATION_MS') ?? 3_600_000;

const WORKER_POLL_INTERVAL_MS = readPositiveIntegerEnv('QUEUE_WORKER_POLL_INTERVAL_MS') ?? 2_000;

const assertKnownQueue = (queueName: string): void => {
    if (!KNOWN_QUEUE_NAME_SET.has(queueName)) {
        throw new Error(`Unsupported queue: ${queueName}`);
    }
};

const toEnqueueRequest = (
    queueName: string,
    payload: QueuePayload,
    options: EnqueueOptions
): EnqueueRequest => ({
    queue: queueName,
    jobKey: payload.jobId ?? randomUUID(),
    payload: payload as unknown as JsonObject,
    maxAttempts: Math.max(1, options.attempts ?? 1),
    backoffType: options.backoff?.type ?? null,
    backoffDelayMs: options.backoff?.delay ?? null
});

export class QueueService {
    private readonly workers = new Set<QueueWorker<never>>();
    private readonly failureHandlers = new Map<string, QueueFailureHandler<QueuePayload>>();
    private readonly settling = new Set<Promise<void>>();

    async close(): Promise<void> {
        await Promise.all([...this.workers].map((worker) => worker.close()));
        this.workers.clear();
        await Promise.all(this.settling);
        await getQueueNotifier().close();
    }

    // A job's failure is settled here and nowhere else, since only the queue knows that the job failed
    // for good: the attempt its worker threw on was the last, or the job outlived its worker twice and
    // maintenance failed it, with no worker left to say so.
    handleFailures<T extends QueuePayload>(queueName: string, handler: QueueFailureHandler<T>): void {
        assertKnownQueue(queueName);
        this.failureHandlers.set(queueName, handler as QueueFailureHandler<QueuePayload>);
    }

    // close() waits for these, since maintenance does not.
    settleFailures(jobs: readonly FailedQueueJob[]): Promise<void> {
        const settled = Promise.all(jobs.map((job) => this.settle(job))).then(() => undefined);
        this.settling.add(settled);
        void settled.finally(() => this.settling.delete(settled));
        return settled;
    }

    async enqueue<T extends QueuePayload>(
        queueName: string,
        payload: T,
        options: EnqueueOptions = {}
    ): Promise<boolean> {
        assertKnownQueue(queueName);
        throwIfJobCancelled();
        if (belongsToPurgedTrajectory(payload)) {
            return false;
        }

        const request = toEnqueueRequest(queueName, payload, options);

        if (options.preserveExistingJob && await getQueueJobStore().isJobLive(queueName, request.jobKey)) {
            return false;
        }

        await getQueueJobStore().deleteTerminalJob(queueName, request.jobKey);

        const inserted = await getQueueJobStore().insertJob(request);
        if (inserted) {
            await getQueueNotifier().notify(queueName);
        }

        return inserted;
    }

    async enqueueBulk<T extends QueuePayload>(
        queueName: string,
        payloads: T[],
        options: EnqueueOptions = {}
    ): Promise<void> {
        if (payloads.length === 0) return;

        assertKnownQueue(queueName);
        throwIfJobCancelled();

        const admitted = payloads.filter((payload) => !belongsToPurgedTrajectory(payload));
        if (admitted.length === 0) return;

        const requests = admitted.map((payload) => toEnqueueRequest(queueName, payload, options));
        const inserted = await getQueueJobStore().insertJobs(queueName, requests);

        if (inserted > 0) {
            await getQueueNotifier().notify(queueName);
        }
    }

    createWorker = <T extends QueuePayload>(
        queueName: string,
        processor: (payload: T, job: QueueJobHandle<T>) => Promise<void>,
        options: CreateWorkerOptions = {}
    ): QueueWorker<T> => {
        assertKnownQueue(queueName);

        const worker = new QueueWorker<T>(queueName, processor, {
            concurrency: options.concurrency ?? 1,
            leaseDurationMs: WORKER_LEASE_DURATION_MS,
            pollIntervalMs: WORKER_POLL_INTERVAL_MS,
            settleFailure: (payload, reason) => this.settleFailures([{
                queue: queueName,
                payload: payload as unknown as JsonObject,
                reason
            }])
        });

        this.workers.add(worker as unknown as QueueWorker<never>);
        return worker;
    };

    retryJobById(jobId: string): Promise<boolean> {
        return getQueueJobStore().retryFailedJobByKey(jobId);
    }

    removeJobById(jobId: string): Promise<boolean> {
        return getQueueJobStore().removeJobByKey(jobId);
    }

    removeJobsForTrajectory(trajectoryId: string): Promise<number> {
        return getQueueJobStore().removeJobsByTrajectory(trajectoryId);
    }

    async findLivePayload<T extends QueuePayload>(queueName: string, jobId: string): Promise<T | null> {
        assertKnownQueue(queueName);
        const job = await getQueueJobStore().findLiveJob(queueName, jobId);
        return job ? job.payload as unknown as T : null;
    }

    getJobCounts(queueName: string): Promise<QueueJobCounts> {
        assertKnownQueue(queueName);
        return getQueueJobStore().countJobsByState(queueName);
    }

    listKnownQueueNames(): readonly string[] {
        return KNOWN_QUEUE_NAMES;
    }

    private async settle(job: FailedQueueJob): Promise<void> {
        const handler = this.failureHandlers.get(job.queue);
        if (!handler) {
            logger.error({
                queue: job.queue,
                reason: job.reason
            }, '@queue-service: a job failed on a queue that has no failure handler; its owner is not told');
            return;
        }

        try {
            await handler(job.payload as QueuePayload, job.reason);
        } catch (error) {
            logger.error({
                err: error,
                queue: job.queue,
                jobId: (job.payload as QueuePayload).jobId
            }, '@queue-service: could not settle a failed job; its owner may not be told');
        }
    }
}

export const getQueueService = singleton((): QueueService => new QueueService());
