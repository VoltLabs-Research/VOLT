import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { connectDaemonDataSource, disconnectDaemonDataSource, getDaemonDataSource } from '@shared/persistence/DataSource';
import { getDaemonEntities } from '@core/bootstrap/entities';
import { DaemonStateListItem } from '@shared/persistence/daemon-state-model';
import { QueueJob } from '@shared/queues/queue-job-model';
import { getQueueJobStore } from '@shared/queues/queue-job-store';
import { QueueMaintenance } from '@shared/queues/QueueMaintenance';
import { getQueueService } from '@shared/queues/QueueService';
import { QUEUE_WORKER_PROCESS_ID } from '@shared/queues/queue-worker-process';
import { getEventDispatcher } from '@shared/events/EventDispatcher';
import { DomainEventBridge } from '@shared/events/DomainEventBridge';
import { registerAnalysisEventMappers } from '@modules/analysis/events/register-analysis-event-mappers';
import { getAnalysisQueueAdmissionController } from '@modules/analysis/services/AnalysisQueueAdmissionController';
import { analysisWorker } from '@modules/analysis/workers/AnalysisWorker';
import { ANALYSIS_QUEUE_NAME } from '@core/constants/queue-names';
import type { TeamClusterDaemonServerEventMessage } from '@shared/contracts/channel/server-event';
import type { AnalysisQueueJobPayload } from '@shared/contracts/types/http-analysis';

// CLUSTER_TEST_DATABASE_URL runs the file on a Postgres instead of an in-memory SQLite.
vi.hoisted(() => {
    Object.assign(process.env, {
        DATABASE_URL: process.env.CLUSTER_TEST_DATABASE_URL ?? 'sqlite::memory:',
        TEAM_CLUSTER_ID: 'cluster-under-test',
        TEAM_CLUSTER_DAEMON_PASSWORD: 'unused',
        VOLT_CLOUD_URL: 'http://127.0.0.1:1',
        // One frame runs at a time, so the next one waits on the frame that is abandoned.
        ANALYSIS_QUEUE_ADMISSION_WINDOW: '1'
    });
});

const HOUR_MS = 3_600_000;
const ANALYSIS_ID = 'a'.repeat(24);

// What reaches the server's event channel.
const sent: TeamClusterDaemonServerEventMessage[] = [];

const frame = (index: number): AnalysisQueueJobPayload => ({
    jobId: `${ANALYSIS_ID}-${index}`,
    name: 'Polyhedral Template Matching',
    teamId: 't'.repeat(24),
    trajectoryId: 'r'.repeat(24),
    analysisId: ANALYSIS_ID,
    timestep: index * 100,
    status: 'queued',
    queueType: ANALYSIS_QUEUE_NAME,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
});

// A worker process that took the job and is gone; the lease names it.
const runUnderGoneProcess = () => getQueueJobStore().claimNextJob(ANALYSIS_QUEUE_NAME, `${randomUUID()}:1`, HOUR_MS);

// This process's own worker, whose lease ran out while it held the job.
const runUntilLeaseLapses = async () => {
    const job = await getQueueJobStore().claimNextJob(ANALYSIS_QUEUE_NAME, `${QUEUE_WORKER_PROCESS_ID}:1`, 1);
    await new Promise((resolve) => setTimeout(resolve, 5));
    return job;
};

const jobsIn = (state: QueueJob['state']) => getDaemonDataSource().getRepository(QueueJob).findBy({ state });

describe('an analysis frame that outlives two workers', () => {
    const maintenance = new QueueMaintenance();

    beforeAll(async () => {
        await connectDaemonDataSource(getDaemonEntities());

        const bridge = new DomainEventBridge({
            emitBufferedMessage: (message) => sent.push(message),
            emitMessage: () => undefined
        });
        registerAnalysisEventMappers(bridge);
        bridge.subscribeAll(getEventDispatcher());

        analysisWorker.resolve().handleFailures();
    });

    afterAll(async () => {
        await getQueueService().close();
        await getQueueJobStore().releaseWorkerPresence();
        await disconnectDaemonDataSource();
    });

    beforeEach(async () => {
        sent.length = 0;
        await getDaemonDataSource().getRepository(QueueJob).clear();
        await getDaemonDataSource().getRepository(DaemonStateListItem).clear();
        await getAnalysisQueueAdmissionController().enqueueInitialJobs([frame(0), frame(1)]);
    });

    test.each([
        ['its worker process is gone', runUnderGoneProcess],
        ['its lease lapses', runUntilLeaseLapses]
    ])('is reported failed, as its worker would, when %s', async (_, outliveWorker) => {
        const first = await outliveWorker();
        await maintenance.runOnce();
        const second = await outliveWorker();
        expect(second?.id).toBe(first?.id);
        await maintenance.runOnce();

        await vi.waitFor(() => expect(sent).toHaveLength(1));
        expect(sent[0]).toEqual({
            type: 'analysis-job-completion',
            jobId: `${ANALYSIS_ID}-0`,
            name: 'Polyhedral Template Matching',
            analysisId: ANALYSIS_ID,
            teamId: 't'.repeat(24),
            trajectoryId: 'r'.repeat(24),
            timestep: 0,
            success: false,
            error: 'DaemonJob::WorkerStopped'
        });

        // The frame it held the analysis's one place for runs next.
        await vi.waitFor(async () => expect((await jobsIn('waiting')).map((job) => job.jobKey)).toEqual([frame(1).jobId]));
        expect((await jobsIn('failed')).map((job) => job.failedReason)).toEqual(['DaemonJob::WorkerStopped']);
    });
});
