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
import type { DaemonStateStore } from '@shared/persistence/DaemonStateStore';
import type { QueueJobHandle } from '@shared/queues/queue-job-handle';

import { BaseWorker } from '@shared/queues/BaseWorker';
import { QueueService, getQueueService } from '@shared/queues/QueueService';
import type { QueueScopeKey, QueueScopeLimitsRegistry } from '@shared/queues/QueueScopeLimitsRegistry';
import type { ClusterObjectStore } from '@shared/contracts/types/cluster-object-store';
import { PIPELINE_QUEUE_NAME } from '@core/constants/queue-names';
import { AnalysisEnvironment, getAnalysisEnvironment } from '@modules/analysis/services/workflow/AnalysisEnvironment';
import type { WorkflowRuntime } from '@modules/analysis/services/workflow/WorkflowRuntime';
import type { DumpTransformService } from '@modules/analysis/services/dump-transform';
import type { PipelineSharedExposureStore } from '@modules/analysis/services/PipelineSharedExposureStore';
import type { PipelineQueueJobPayload } from '@shared/contracts/types/http-analysis';
import type { AnalysisDataStore } from '@modules/analysis/services/AnalysisDataStore';
import type { ArtifactUploadQueue } from '@modules/plugin/services/artifacts/ArtifactUploadQueue';
import type { DaemonJobReporter } from '@modules/jobs/services/DaemonJobReporter';
import { pipelineAnalysisReportsOf, processPipelineJob } from '@modules/analysis/workers/process-pipeline-job';

export class PipelineWorker extends BaseWorker<PipelineQueueJobPayload> {
    protected readonly queueName = PIPELINE_QUEUE_NAME;
    protected readonly scopeKey: QueueScopeKey = 'analysisProcessing';

    constructor(
        queueService: QueueService,
        queueScopeLimitsRegistry: QueueScopeLimitsRegistry,
        private readonly analysisDataStore: AnalysisDataStore,
        private readonly analysisEnvironment: AnalysisEnvironment,
        private readonly artifactUploadQueue: ArtifactUploadQueue,
        private readonly daemonJobReporter: DaemonJobReporter,
        private readonly workflowRuntime: WorkflowRuntime,
        private readonly dumpTransformService: DumpTransformService,
        private readonly pipelineSharedExposureStore: PipelineSharedExposureStore,
        private readonly objectStore: ClusterObjectStore,
        private readonly stateStore: DaemonStateStore
    ) {
        super({
            queueService,
            scopeLimitsRegistry: queueScopeLimitsRegistry
        });
    }

    protected async process(payload: PipelineQueueJobPayload, job: QueueJobHandle<PipelineQueueJobPayload>): Promise<void> {
        await processPipelineJob(payload, {
            analysisDataStore: this.analysisDataStore,
            analysisEnvironment: this.analysisEnvironment,
            artifactUploadQueue: this.artifactUploadQueue,
            daemonJobReporter: this.daemonJobReporter,
            workflowRuntime: this.workflowRuntime,
            dumpTransformService: this.dumpTransformService,
            pipelineSharedExposureStore: this.pipelineSharedExposureStore,
            objectStore: this.objectStore,
            stateStore: this.stateStore
        }, job.signal);
    }

    protected async failed(payload: PipelineQueueJobPayload, reason: string): Promise<void> {
        const reports = await pipelineAnalysisReportsOf(payload, this.stateStore);
        await Promise.all(reports.map((report) => this.daemonJobReporter.reportAnalysisFailed({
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
    resolve: singleton((): PipelineWorker => new PipelineWorker(getQueueService(), getQueueScopeLimitsRegistry(), getAnalysisDataStore(), getAnalysisEnvironment(), getArtifactUploadQueue(), getDaemonJobReporter(), getWorkflowRuntime(), getDumpTransformService(), getPipelineSharedExposureStore(), getObjectStore(), getDaemonStateStore()))
};
