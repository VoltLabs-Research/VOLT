import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { connectDaemonDataSource, disconnectDaemonDataSource } from '@shared/persistence/DataSource';
import { QueueJob } from '@shared/queues/queue-job-model';
import { getQueueService } from '@shared/queues/QueueService';
import { TRAJECTORY_GLB_QUEUE_NAME } from '@core/constants/queue-names';

vi.hoisted(() => {
    Object.assign(process.env, {
        DATABASE_URL: 'sqlite::memory:',
        TEAM_CLUSTER_ID: 'cluster-under-test',
        TEAM_CLUSTER_DAEMON_PASSWORD: 'unused',
        VOLT_CLOUD_URL: 'http://127.0.0.1:1',
        QUEUE_WORKER_POLL_INTERVAL_MS: '20'
    });
});

describe('a job whose attempts all throw', () => {
    beforeAll(async () => {
        await connectDaemonDataSource([QueueJob]);
    });

    afterAll(async () => {
        await getQueueService().close();
        await disconnectDaemonDataSource();
    });

    test('is settled once, after its last attempt, with what that attempt threw', async () => {
        const attempts: number[] = [];
        const failures: [string | undefined, string][] = [];
        getQueueService().handleFailures<{ jobId?: string }>(TRAJECTORY_GLB_QUEUE_NAME, async (payload, reason) => {
            failures.push([payload.jobId, reason]);
        });
        const worker = getQueueService().createWorker(TRAJECTORY_GLB_QUEUE_NAME, async () => {
            attempts.push(attempts.length + 1);
            throw new Error(`attempt ${attempts.length} failed`);
        });

        await getQueueService().enqueue(TRAJECTORY_GLB_QUEUE_NAME, { jobId: 'glb-0' }, { attempts: 3 });

        await vi.waitFor(() => expect(failures).toHaveLength(1));
        expect(attempts).toEqual([1, 2, 3]);
        expect(failures).toEqual([['glb-0', 'attempt 3 failed']]);
        await worker.close();
    });
});
