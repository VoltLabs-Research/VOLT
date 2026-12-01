import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { connectDaemonDataSource, disconnectDaemonDataSource, getDaemonDataSource } from '@shared/persistence/DataSource';
import { getDaemonEntities } from '@core/bootstrap/entities';
import { getQueueService } from '@shared/queues/QueueService';
import { getQueueJobStore } from '@shared/queues/queue-job-store';
import { getJobCancellationRegistry, throwIfAborted, throwIfJobCancelled } from '@shared/queues/job-cancellation';
import { getRuntimeStateCleanupControl } from '@modules/jobs/services/RuntimeStateCleanupControl';
import { getJobControl } from '@modules/jobs/services/JobControl';
import { getDaemonJobReporter } from '@modules/jobs/services/DaemonJobReporter';
import { getEventDispatcher } from '@shared/events/EventDispatcher';
import { getFilesystemObjectStore } from '@shared/storage/FilesystemObjectStore';
import { PIPELINE_QUEUE_NAME, TRAJECTORY_GLB_QUEUE_NAME, TRAJECTORY_RASTER_QUEUE_NAME } from '@core/constants/queue-names';

const objectStoreRoot = vi.hoisted(() => {
    // Hoisted above the imports, which may read the config, so the built-ins are fetched here.
    const { mkdtempSync } = process.getBuiltinModule('node:fs');
    const { tmpdir } = process.getBuiltinModule('node:os');
    const { join } = process.getBuiltinModule('node:path');
    const root = mkdtempSync(join(tmpdir(), 'volt-job-cancellation-'));
    Object.assign(process.env, {
        DATABASE_URL: 'sqlite::memory:',
        OBJECT_STORE_ROOT: root,
        TEAM_CLUSTER_ID: 'cluster-under-test',
        TEAM_CLUSTER_DAEMON_PASSWORD: 'unused',
        VOLT_CLOUD_URL: 'http://127.0.0.1:1'
    });
    return root;
});

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const waitFor = async (predicate: () => boolean, timeoutMs = 10_000): Promise<void> => {
    const deadline = Date.now() + timeoutMs;
    while (!predicate()) {
        if (Date.now() > deadline) throw new Error('waitFor timed out');
        await wait(20);
    }
};

const countJobsOf = async (trajectoryId: string): Promise<number> => {
    const rows = await getDaemonDataSource().manager.query<{ total: number }[]>(
        `SELECT count(*) AS total FROM queue_jobs WHERE json_extract(payload, '$.trajectoryId') = ?`,
        [trajectoryId]
    );
    return Number(rows[0].total);
};

const publishedJobIds = async (operation: () => Promise<void>): Promise<string[]> => {
    const dispatcher = getEventDispatcher();
    const published: string[] = [];
    const publish = vi.spyOn(dispatcher, 'publish').mockImplementation(async (event) => {
        published.push(String((event as unknown as { payload?: { jobId?: string } }).payload?.jobId));
    });
    try {
        await operation();
    } finally {
        publish.mockRestore();
    }
    return published;
};

const job = (jobId: string, trajectoryId: string) => ({
    jobId,
    trajectoryId
});

beforeAll(async () => {
    await connectDaemonDataSource(getDaemonEntities());
});

afterAll(async () => {
    await getQueueService().close();
    await disconnectDaemonDataSource();
    fs.rmSync(objectStoreRoot, {
        recursive: true,
        force: true
    });
});

describe('trajectory runtime cleanup', () => {
    // The worker checks only its job's signal and the object store refuses the write by key, so the
    // purge holds where the job's async context does not reach.
    test('cancels the running job, removes the queued ones and refuses new jobs and writes', async () => {
        const queue = getQueueService();
        const started: string[] = [];
        let refusedWrite: unknown = null;

        const worker = queue.createWorker<{ jobId: string; trajectoryId: string }>(
            TRAJECTORY_RASTER_QUEUE_NAME,
            async (payload, handle) => {
                started.push(payload.jobId);
                if (payload.trajectoryId !== 'trajectory-deleted') return;

                while (!handle.signal.aborted) {
                    await wait(10);
                }
                try {
                    await getFilesystemObjectStore().putObjectStream({
                        bucket: 'rasterizer',
                        objectKey: `trajectory-${payload.trajectoryId}/previews/late.png`,
                        stream: Readable.from([Buffer.from('late')]),
                        size: 4
                    });
                } catch (error) {
                    refusedWrite = error;
                }
                throwIfAborted(handle.signal);
            },
            { concurrency: 1 }
        );

        try {
            await queue.enqueue(TRAJECTORY_RASTER_QUEUE_NAME, job('raster-1', 'trajectory-deleted'));
            await queue.enqueue(TRAJECTORY_RASTER_QUEUE_NAME, job('raster-2', 'trajectory-deleted'));
            await queue.enqueue(TRAJECTORY_GLB_QUEUE_NAME, job('glb-1', 'trajectory-deleted'));
            await queue.enqueue(TRAJECTORY_GLB_QUEUE_NAME, job('glb-2', 'trajectory-kept'));
            await waitFor(() => started.includes('raster-1'));

            const result = await getRuntimeStateCleanupControl().cleanupTrajectoryRuntimeState({
                trajectoryId: 'trajectory-deleted'
            });

            expect(result.cancelledJobs).toBe(1);
            expect(result.unsettledJobs).toBe(0);
            expect(result.removedJobs).toBe(3);
            expect(await countJobsOf('trajectory-deleted')).toBe(0);
            expect(await countJobsOf('trajectory-kept')).toBe(1);
            expect(refusedWrite, 'the cancelled job could still write').toBeTruthy();
            expect(fs.existsSync(path.join(objectStoreRoot, 'rasterizer', 'trajectory-trajectory-deleted', 'previews', 'late.png'))).toBe(false);

            expect(await queue.enqueue(TRAJECTORY_RASTER_QUEUE_NAME, job('raster-3', 'trajectory-deleted'))).toBe(false);
            await queue.enqueueBulk(TRAJECTORY_RASTER_QUEUE_NAME, [
                job('raster-4', 'trajectory-deleted'),
                job('raster-5', 'trajectory-kept')
            ]);
            expect(await countJobsOf('trajectory-deleted')).toBe(0);

            await waitFor(() => started.includes('raster-5'));
            expect(started).toEqual(['raster-1', 'raster-5']);

            // A write outside any job must not land in the deleted trajectory either.
            await expect(getFilesystemObjectStore().putObject({
                bucket: 'plugins',
                objectKey: 'plugins/trajectory-trajectory-deleted/analysis-1/output.json',
                body: Buffer.from('{}')
            })).rejects.toThrow();
        } finally {
            await worker.close();
        }
    });
});

describe('job reports', () => {
    test('drops the reports about a purged trajectory and sends the rest', async () => {
        getJobCancellationRegistry().cancelTrajectory('trajectory-purged');
        const reporter = getDaemonJobReporter();

        const published = await publishedJobIds(async () => {
            await reporter.reportRasterStarted({
                jobId: 'raster-purged',
                teamId: 'team',
                trajectoryId: 'trajectory-purged'
            });
            await reporter.reportRasterStarted({
                jobId: 'raster-live',
                teamId: 'team',
                trajectoryId: 'trajectory-live'
            });
        });

        expect(published).toEqual(['raster-live']);
    });

    test('drops the reports of a job cancelled by id, through its async context', async () => {
        const registry = getJobCancellationRegistry();
        const reporter = getDaemonJobReporter();

        const published = await publishedJobIds(async () => {
            await expect(registry.run({
                queue: 'queue',
                jobKey: 'job-cancelled',
                trajectoryId: 'trajectory-k'
            }, async () => {
                registry.cancelJob('job-cancelled');
                await wait(1);
                await reporter.reportRasterStarted({
                    jobId: 'job-cancelled',
                    teamId: 'team',
                    trajectoryId: 'trajectory-k'
                });
                throwIfJobCancelled();
            })).rejects.toThrow();
        });

        expect(published).toEqual([]);
    });
});

describe('jobs.remove-running', () => {
    test('finds the pipeline job of a stage id, with or without an async context', async () => {
        const registry = getJobCancellationRegistry();
        let refused: unknown = null;

        await expect(registry.run({
            queue: 'queue',
            jobKey: 'pipeline-c-t-1-run',
            trajectoryId: 'trajectory-s'
        }, async () => {
            await wait(1);
            registry.cancelJob('pipeline-c-t-1-run');
            try {
                throwIfJobCancelled('pipeline-c-t-1-run:analysis-1');
            } catch (error) {
                refused = error;
                throw error;
            }
        })).rejects.toThrow();

        expect(refused).toBeTruthy();
    });

    test('cancels a pipeline job only once its last analysis stage is removed', async () => {
        const pipelineJobId = 'pipeline-cluster-trajectory-p-10-run';
        await getQueueService().enqueue(PIPELINE_QUEUE_NAME, {
            jobId: pipelineJobId,
            trajectoryId: 'trajectory-p',
            stages: [
                {
                    kind: 'plugin',
                    analysisId: 'analysis-1'
                },
                { kind: 'slice' },
                {
                    kind: 'plugin',
                    analysisId: 'analysis-2'
                },
                {
                    kind: 'plugin',
                    analysisId: 'analysis-cached',
                    cacheHit: true
                }
            ]
        });

        const first = await getJobControl().removeRunningJobs({ jobIds: [`${pipelineJobId}:analysis-1`] });
        expect(first.affectedJobIds).toEqual([`${pipelineJobId}:analysis-1`]);
        expect(await getQueueJobStore().findLiveJob(PIPELINE_QUEUE_NAME, pipelineJobId), 'analysis-2 still needs it').toBeTruthy();

        const cached = await getJobControl().removeRunningJobs({ jobIds: [`${pipelineJobId}:analysis-cached`] });
        expect(cached.affectedJobs, 'a cache-hit stage is no job of its own').toBe(0);

        const second = await getJobControl().removeRunningJobs({ jobIds: [`${pipelineJobId}:analysis-2`] });
        expect(second.affectedJobIds).toEqual([`${pipelineJobId}:analysis-2`]);
        expect(await getQueueJobStore().findLiveJob(PIPELINE_QUEUE_NAME, pipelineJobId)).toBeNull();
    });
});
