import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { connectDaemonDataSource, disconnectDaemonDataSource, getDaemonDataSource } from '@shared/persistence/DataSource';
import { getDatabaseDialect } from '@shared/persistence/dialect';
import { QueueJob } from '@shared/queues/queue-job-model';
import { PostgresQueueJobStore } from '@shared/queues/PostgresQueueJobStore';
import { SqliteQueueJobStore } from '@shared/queues/SqliteQueueJobStore';
import type { QueueJobStore } from '@shared/queues/queue-job-store-contract';

// The column types are read from DATABASE_URL when the model loads. CLUSTER_TEST_DATABASE_URL runs
// the file on a Postgres instead of an in-memory SQLite.
vi.hoisted(() => {
    Object.assign(process.env, {
        DATABASE_URL: process.env.CLUSTER_TEST_DATABASE_URL ?? 'sqlite::memory:',
        TEAM_CLUSTER_ID: 'cluster-under-test',
        TEAM_CLUSTER_DAEMON_PASSWORD: 'unused',
        VOLT_CLOUD_URL: 'http://127.0.0.1:1'
    });
});

const QUEUE = 'analysis-processing';
const HOUR_MS = 3_600_000;

const newStore = (): QueueJobStore => getDatabaseDialect() === 'sqlite' ? new SqliteQueueJobStore() : new PostgresQueueJobStore();

// A worker process as the queue sees one: its presence, and the slots it leases jobs under.
const workerProcess = () => {
    const id = randomUUID();
    const store = newStore();
    return {
        id,
        store,
        claim: () => store.claimNextJob(QUEUE, `${id}:1`, HOUR_MS)
    };
};

const enqueue = (store: QueueJobStore) => store.insertJob({
    queue: QUEUE,
    jobKey: randomUUID(),
    payload: {},
    maxAttempts: 1,
    backoffType: null,
    backoffDelayMs: null
});

const stateOf = async (id: string) => (await getDaemonDataSource().getRepository(QueueJob).findOneByOrFail({ id })).state;

describe('leases of a worker process that is gone', () => {
    beforeAll(async () => {
        await connectDaemonDataSource([QueueJob]);
    });

    afterAll(async () => {
        await disconnectDaemonDataSource();
    });

    beforeEach(async () => {
        await getDaemonDataSource().getRepository(QueueJob).clear();
    });

    test('are taken back at once, and run again', async () => {
        const crashed = workerProcess();
        const restarted = workerProcess();
        await crashed.store.holdWorkerPresence(crashed.id);
        await enqueue(crashed.store);
        const job = await crashed.claim();
        await crashed.store.releaseWorkerPresence();

        await restarted.store.holdWorkerPresence(restarted.id);
        expect(await restarted.store.reclaimOrphanedJobs(restarted.id)).toEqual({
            requeued: 1,
            failed: []
        });

        const again = await restarted.claim();
        expect(again?.id).toBe(job?.id);
        await restarted.store.releaseWorkerPresence();
    });

    test('leaves the process its own leases', async () => {
        const worker = workerProcess();
        await worker.store.holdWorkerPresence(worker.id);
        await enqueue(worker.store);
        const job = await worker.claim();

        expect(await worker.store.reclaimOrphanedJobs(worker.id)).toEqual({
            requeued: 0,
            failed: []
        });
        expect(await stateOf(job!.id)).toBe('active');
        await worker.store.releaseWorkerPresence();
    });

    test('fails a job the second time it outlives its worker', async () => {
        const first = workerProcess();
        const second = workerProcess();
        const third = workerProcess();
        await enqueue(first.store);
        const job = await first.claim();

        await second.store.reclaimOrphanedJobs(second.id);
        await second.claim();
        expect(await third.store.reclaimOrphanedJobs(third.id)).toEqual({
            requeued: 0,
            failed: [{
                queue: QUEUE,
                payload: {},
                reason: 'DaemonJob::WorkerStopped'
            }]
        });
        expect(await stateOf(job!.id)).toBe('failed');
    });

    // Only Postgres has peers: on SQLite the daemon's file is its own.
    test.runIf(process.env.CLUSTER_TEST_DATABASE_URL)('leaves a live peer on the same Postgres its leases until its presence ends', async () => {
        const peer = workerProcess();
        const restarted = workerProcess();
        await peer.store.holdWorkerPresence(peer.id);
        await enqueue(peer.store);
        const job = await peer.claim();

        expect(await restarted.store.reclaimOrphanedJobs(restarted.id)).toEqual({
            requeued: 0,
            failed: []
        });
        expect(await stateOf(job!.id)).toBe('active');

        await peer.store.releaseWorkerPresence();
        expect(await restarted.store.reclaimOrphanedJobs(restarted.id)).toEqual({
            requeued: 1,
            failed: []
        });
    });
});
