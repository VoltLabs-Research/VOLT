import { DeferJobError } from '@shared/queues/queue-job-handle';
import { logger } from '@shared/logger';
import type { QueueJobHandle } from '@shared/queues/queue-job-handle';
import type { QueueWorker } from '@shared/queues/QueueWorker';
import type { QueuePayload, QueueService } from '@shared/queues/QueueService';
import type { QueueScopeKey, QueueScopeLimitsRegistry } from '@shared/queues/QueueScopeLimitsRegistry';
import type { DaemonJobIdentity } from '@volt/contracts/modules/cluster/daemon-events';

const SCOPE_DEFERRED_RETRY_MS = 1_000;
const SCOPE_DEFERRED_RETRY_JITTER_MS = 1_500;

const nextScopeDeferredRetryMs = (): number =>
    SCOPE_DEFERRED_RETRY_MS + Math.floor(Math.random() * SCOPE_DEFERRED_RETRY_JITTER_MS);

interface BaseWorkerDependencies {
    queueService: QueueService;
    scopeLimitsRegistry?: QueueScopeLimitsRegistry;
}

export abstract class BaseWorker<TPayload extends QueuePayload> {
    protected abstract readonly queueName: string;
    protected readonly scopeKey?: QueueScopeKey;
    private worker: QueueWorker<TPayload> | null = null;

    constructor(protected readonly baseDeps: BaseWorkerDependencies) {}

    start(concurrency = 1): void {
        if (this.worker) return;

        this.worker = this.baseDeps.queueService.createWorker<TPayload>(
            this.queueName,
            (payload, job) => this.runWithScope(payload, job),
            { concurrency }
        );

        this.worker.on('failed', (job, error) => {
            logger.error({
                err: error,
                jobId: job?.id,
                queueName: this.queueName
            }, 'Queue worker job failed');
        });

        logger.info({
            queueName: this.queueName,
            concurrency
        }, 'Queue worker started');
    }

    async stop(): Promise<void> {
        if (!this.worker) return;

        await this.worker.close();
        this.worker = null;
        logger.info({ queueName: this.queueName }, 'Queue worker stopped');
    }

    setConcurrency(concurrency: number): void {
        if (!this.worker) return;

        this.worker.setConcurrency(concurrency);
    }

    handleFailures(): void {
        this.baseDeps.queueService.handleFailures<TPayload>(this.queueName, (payload, reason) => this.failed(payload, reason));
    }

    private async runWithScope(payload: TPayload, job: QueueJobHandle<TPayload>): Promise<void> {
        const registry = this.baseDeps.scopeLimitsRegistry;
        const scopeKey = this.scopeKey;

        if (!registry || !scopeKey) {
            return this.process(payload, job);
        }

        const { trajectoryId, analysisId } = payload as Partial<DaemonJobIdentity>;
        if (!trajectoryId) {
            return this.process(payload, job);
        }

        const release = registry.tryAcquire(scopeKey, trajectoryId, analysisId);
        if (!release) {
            await job.moveToDelayed(Date.now() + nextScopeDeferredRetryMs());
            throw new DeferJobError();
        }

        try {
            await this.process(payload, job);
        } finally {
            release();
        }
    }

    protected abstract process(payload: TPayload, job: QueueJobHandle<TPayload>): Promise<void>;

    // The job failed for good: its last attempt threw, or it outlived its worker twice. Says so
    // through the same reports a worker's own failure sends, from the payload alone, since the
    // process that ran it may be gone.
    protected abstract failed(payload: TPayload, reason: string): Promise<void>;
}
