import { singleton } from '@shared/utilities/singleton';
import type { WorkerBinding } from '@shared/queues/worker-registry';
import { getQueueScopeLimitsRegistry } from '@shared/queues/QueueScopeLimitsRegistry';
import { getAnalysisDataStore } from '@modules/analysis/services/AnalysisDataStore';
import { getArtifactUploadQueue } from '@modules/plugin/services/artifacts/ArtifactUploadQueue';
import { getDaemonJobReporter } from '@modules/jobs/services/DaemonJobReporter';
import { getWorkflowRuntime } from '@modules/analysis/services/workflow/WorkflowRuntime';
import { getAnalysisQueueAdmissionController } from '@modules/analysis/services/AnalysisQueueAdmissionController';
import { getAnalysisProvenanceCollector } from '@modules/analysis/services/AnalysisProvenanceCollector';

import { BaseWorker } from '@shared/queues/BaseWorker';
import { QueueService, getQueueService } from '@shared/queues/QueueService';
import type { QueueScopeKey, QueueScopeLimitsRegistry } from '@shared/queues/QueueScopeLimitsRegistry';
import { ANALYSIS_QUEUE_NAME } from '@core/constants/queue-names';
import type { AnalysisQueueAdmissionController } from '@modules/analysis/services/AnalysisQueueAdmissionController';
import { AnalysisEnvironment, getAnalysisEnvironment } from '@modules/analysis/services/workflow/AnalysisEnvironment';
import type { WorkflowRuntime } from '@modules/analysis/services/workflow/WorkflowRuntime';
import type { AnalysisQueueJobPayload } from '@shared/contracts/types/http-analysis';
import type { AnalysisDataStore } from '@modules/analysis/services/AnalysisDataStore';
import type { ArtifactUploadQueue } from '@modules/plugin/services/artifacts/ArtifactUploadQueue';
import type { DaemonJobReporter } from '@modules/jobs/services/DaemonJobReporter';
import { analysisJobReportOf, processAnalysisJob } from '@modules/analysis/workers/process-analysis-job';
import { logAndSwallow } from '@shared/utilities/error-message';
import type { AnalysisProvenanceCollector } from '@modules/analysis/services/AnalysisProvenanceCollector';

export class AnalysisWorker extends BaseWorker<AnalysisQueueJobPayload> {
    protected readonly queueName = ANALYSIS_QUEUE_NAME;
    protected readonly scopeKey: QueueScopeKey = 'analysisProcessing';

    constructor(
        queueService: QueueService,
        queueScopeLimitsRegistry: QueueScopeLimitsRegistry,
        private readonly analysisDataStore: AnalysisDataStore,
        private readonly analysisEnvironment: AnalysisEnvironment,
        private readonly artifactUploadQueue: ArtifactUploadQueue,
        private readonly daemonJobReporter: DaemonJobReporter,
        private readonly workflowRuntime: WorkflowRuntime,
        private readonly analysisQueueAdmissionController: AnalysisQueueAdmissionController,
        private readonly analysisProvenanceCollector: AnalysisProvenanceCollector
    ) {
        super({
            queueService,
            scopeLimitsRegistry: queueScopeLimitsRegistry
        });
    }

    protected async process(payload: AnalysisQueueJobPayload): Promise<void> {
        await processAnalysisJob(payload, {
            analysisDataStore: this.analysisDataStore,
            analysisEnvironment: this.analysisEnvironment,
            artifactUploadQueue: this.artifactUploadQueue,
            daemonJobReporter: this.daemonJobReporter,
            workflowRuntime: this.workflowRuntime,
            analysisProvenanceCollector: this.analysisProvenanceCollector
        });
        await this.admitNextFrame(payload);
    }

    protected async failed(payload: AnalysisQueueJobPayload, reason: string): Promise<void> {
        await this.daemonJobReporter.reportAnalysisFailed({
            ...analysisJobReportOf(payload),
            error: reason
        });
        await this.admitNextFrame(payload);
    }

    // The frames past the admission window wait their turn, and each frame that is done lets one in.
    private async admitNextFrame(payload: AnalysisQueueJobPayload): Promise<void> {
        await this.analysisQueueAdmissionController.enqueueNextDeferredJob(payload.analysisId).catch(
            logAndSwallow('error', {
                jobId: payload.jobId,
                analysisId: payload.analysisId
            }, 'Deferred analysis admission failed; remaining deferred frames will not run')
        );
    }
}

export const analysisWorker: WorkerBinding = {
    name: 'analysis',
    scope: 'compute',
    concurrencyKey: 'analysis',
    tracksConcurrencyWhileRunning: true,
    resolve: singleton((): AnalysisWorker => new AnalysisWorker(getQueueService(), getQueueScopeLimitsRegistry(), getAnalysisDataStore(), getAnalysisEnvironment(), getArtifactUploadQueue(), getDaemonJobReporter(), getWorkflowRuntime(), getAnalysisQueueAdmissionController(), getAnalysisProvenanceCollector()))
};
