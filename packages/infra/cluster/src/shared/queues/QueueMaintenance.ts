import { logger } from '@shared/logger';
import { getQueueJobStore } from '@shared/queues/queue-job-store';
import { QUEUE_WORKER_PROCESS_ID } from '@shared/queues/queue-worker-process';
import { readPositiveIntegerEnv } from '@shared/utilities/env';
import { singleton } from '@shared/utilities/singleton';
import { sweepExpiredDaemonState } from '@shared/persistence/DaemonStateStore';

const MAINTENANCE_INTERVAL_MS = readPositiveIntegerEnv('QUEUE_MAINTENANCE_INTERVAL_MS') ?? 60_000;

export class QueueMaintenance {
    private timer: NodeJS.Timeout | null = null;
    private running = false;

    // Before this process takes a job: a peer that saw its leases without its presence would take
    // them back.
    async start(): Promise<void> {
        if (this.timer) return;

        await getQueueJobStore().holdWorkerPresence(QUEUE_WORKER_PROCESS_ID);
        await this.runOnce();

        this.timer = setInterval(() => void this.runOnce(), MAINTENANCE_INTERVAL_MS);
        this.timer.unref();

        logger.info({ intervalMs: MAINTENANCE_INTERVAL_MS }, '@queue-maintenance: started');
    }

    // After the workers stopped, since the presence vouches for their leases.
    async stop(): Promise<void> {
        if (!this.timer) return;

        clearInterval(this.timer);
        this.timer = null;
        await getQueueJobStore().releaseWorkerPresence();
    }

    async runOnce(): Promise<void> {
        if (this.running) return;
        this.running = true;

        try {
            await getQueueJobStore().holdWorkerPresence(QUEUE_WORKER_PROCESS_ID);

            // A worker process that crashed, this daemon's previous run among them, holds its jobs
            // for the rest of their lease, an hour; they are taken back as soon as it is gone.
            const orphaned = await getQueueJobStore().reclaimOrphanedJobs(QUEUE_WORKER_PROCESS_ID);
            if (orphaned.requeued > 0 || orphaned.failed > 0) {
                logger.warn(orphaned, '@queue-maintenance: reclaimed jobs of worker processes that are gone');
            }

            const reclaimed = await getQueueJobStore().reclaimStalledJobs();
            if (reclaimed.requeued > 0 || reclaimed.failed > 0) {
                logger.warn(reclaimed, '@queue-maintenance: reclaimed jobs with lapsed leases');
            }

            const [purged, swept] = await Promise.all([
                getQueueJobStore().purgeExpiredTerminalJobs(),
                sweepExpiredDaemonState()
            ]);

            if (purged > 0 || swept > 0) {
                logger.info({
                    purged,
                    swept
                }, '@queue-maintenance: reclaimed space');
            }
        } catch (error) {
            logger.error({ err: error }, '@queue-maintenance: pass failed');
        } finally {
            this.running = false;
        }
    }
}

export const getQueueMaintenance = singleton((): QueueMaintenance => new QueueMaintenance());
