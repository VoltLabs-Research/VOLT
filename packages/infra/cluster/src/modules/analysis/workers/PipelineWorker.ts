import { singleton } from '@shared/utilities/singleton';
import type { WorkerBinding } from '@shared/queues/worker-registry';
import { getQueueScopeLimitsRegistry } from '@shared/queues/QueueScopeLimitsRegistry';
import { getAnalysisDataStore } from '@modules/analysis/services/AnalysisDataStore';
import { getArtifactUploadQueue } from '@modules/plugin/services/artifacts/ArtifactUploadQueue';
import { getDaemonJobReporter } from '@modules/jobs/services/DaemonJobReporter';
import { getWorkflowRuntime } from '@modules/analysis/services/workflow/WorkflowRuntime';
import { getDumpTransformService } from '@modules/analysis/services/dump-transform';
import { getPipelineSharedExposureStore } from '@modules/analysis/services/PipelineSharedExposureStore';
import { getObjectStore } from '@shared/storage/ClusterObjectStore';
import { getDaemonStateStore } from '@shared/persistence/DaemonStateStore';
import type { QueueJobHandle } from '@shared/queues/queue-job-handle';

import { BaseWorker } from '@shared/queues/BaseWorker';
import { QueueService, getQueueService } from '@shared/queues/QueueService';
import type { QueueScopeKey, QueueScopeLimitsRegistry } from '@shared/queues/QueueScopeLimitsRegistry';
import { PIPELINE_QUEUE_NAME } from '@core/constants/queue-names';
import { getAnalysisEnvironment } from '@modules/analysis/services/workflow/AnalysisEnvironment';
import type { PipelineQueueJobPayload } from '@shared/contracts/types/http-analysis';
import { pipelineAnalysisReportsOf, processPipelineJob, type ProcessPipelineJobDependencies } from '@modules/analysis/workers/process-pipeline-job';

export class PipelineWorker extends BaseWorker<PipelineQueueJobPayload> {
    protected readonly queueName = PIPELINE_QUEUE_NAME;
    protected readonly scopeKey: QueueScopeKey = 'analysisProcessing';

    constructor(
        queueService: QueueService,
        queueScopeLimitsRegistry: QueueScopeLimitsRegistry,
        private readonly jobDependencies: ProcessPipelineJobDependencies
    ) {
        super({
            queueService,
            scopeLimitsRegistry: queueScopeLimitsRegistry
        });
    }

    protected async process(payload: PipelineQueueJobPayload, job: QueueJobHandle<PipelineQueueJobPayload>): Promise<void> {
        await processPipelineJob(payload, this.jobDependencies, job.signal);
    }

    protected async failed(payload: PipelineQueueJobPayload, reason: string): Promise<void> {
        const { stateStore, daemonJobReporter } = this.jobDependencies;
        const reports = await pipelineAnalysisReportsOf(payload, stateStore);
        await Promise.all(reports.map((report) => daemonJobReporter.reportAnalysisFailed({
            ...report,
            error: reason
        })));
    }
}

export const pipelineWorker: WorkerBinding = {
    name: 'pipeline',
    scope: 'compute',
    concurrencyKey: 'analysis',
    tracksConcurrencyWhileRunning: true,
    resolve: singleton((): PipelineWorker => new PipelineWorker(getQueueService(), getQueueScopeLimitsRegistry(), {
        analysisDataStore: getAnalysisDataStore(),
        analysisEnvironment: getAnalysisEnvironment(),
        artifactUploadQueue: getArtifactUploadQueue(),
        daemonJobReporter: getDaemonJobReporter(),
        workflowRuntime: getWorkflowRuntime(),
        dumpTransformService: getDumpTransformService(),
        pipelineSharedExposureStore: getPipelineSharedExposureStore(),
        objectStore: getObjectStore(),
        stateStore: getDaemonStateStore()
    }))
};
