import { afterAll, describe, expect, test, vi } from 'vitest';
import { rmSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { processPipelineJob, type ProcessPipelineJobDependencies } from '@modules/analysis/workers/process-pipeline-job';
import type { PipelineQueueJobPayload } from '@shared/contracts/types/http-analysis';

const dataDir = vi.hoisted(() => {
    const dir = `${process.env.TMPDIR ?? '/tmp'}/volt-pipeline-cache-hit-${process.pid}`;
    process.env.DAEMON_DATA_DIR = dir;
    return dir;
});

// The frame's dump, as the object store would hand it over.
vi.mock('@modules/analysis/services/workflow/dump-download', () => ({
    downloadCompressedDump: async (_store: unknown, _key: string, _cluster: string, localDir: string) => {
        const { mkdir } = await import('node:fs/promises');
        await mkdir(localDir, { recursive: true });
        const file = path.join(localDir, `frame-${Math.random().toString(36).slice(2)}.dump`);
        await writeFile(file, 'ITEM: TIMESTEP\n0\n');
        return file;
    }
}));

const SOURCE_ANALYSIS_ID = 'b'.repeat(24);

const payload: PipelineQueueJobPayload = {
    jobId: `${'c'.repeat(24)}-0`,
    teamId: 'team-under-test',
    status: 'queued',
    queueType: 'analysis_pipeline',
    name: 'Pipeline',
    trajectoryId: 'd'.repeat(24),
    storageClusterId: 'cluster-under-test',
    timestep: 0,
    stages: [{
        kind: 'plugin',
        pluginId: 'ptm',
        pluginDisplayName: 'Polyhedral Template Matching',
        cacheHit: true,
        cacheSourceAnalysisId: SOURCE_ANALYSIS_ID,
        sharedExposureIds: []
    }],
    createdAt: new Date(0).toISOString(),
    updatedAt: new Date(0).toISOString()
};

afterAll(() => {
    rmSync(dataDir, {
 recursive: true, force: true 
});
});

describe('a pipeline stage served from cache', () => {
    test('leaves the analysis it reuses as that analysis left it', async () => {
        const reports: Array<{ name: string; analysisId?: string }> = [];
        const daemonJobReporter = new Proxy({}, {
            get: (_target, name) => async (input: { analysisId?: string }) => {
                reports.push({
 name: String(name), analysisId: input?.analysisId 
});
            }
        });
        const deps = {
            daemonJobReporter,
            pipelineSharedExposureStore: { fetch: async () => null },
            stateStore: { getValue: async () => null },
            objectStore: {},
            dumpTransformService: { merge: async () => undefined }
        } as unknown as ProcessPipelineJobDependencies;

        await processPipelineJob(payload, deps, new AbortController().signal);

        // Its log and stages belong to the run that computed it; a later run reusing it writes neither.
        expect(reports.filter((report) => report.analysisId === SOURCE_ANALYSIS_ID)).toEqual([]);
    });
});
