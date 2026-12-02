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
import { getAnalysisEnvironment } from '@modules/analysis/services/workflow/AnalysisEnvironment';
import type { AnalysisQueueJobPayload } from '@shared/contracts/types/http-analysis';
import { analysisJobReportOf, processAnalysisJob, type ProcessAnalysisJobDependencies } from '@modules/analysis/workers/process-analysis-job';
import { logAndSwallow } from '@shared/utilities/error-message';

export class AnalysisWorker extends BaseWorker<AnalysisQueueJobPayload> {
    protected readonly queueName = ANALYSIS_QUEUE_NAME;
    protected readonly scopeKey: QueueScopeKey = 'analysisProcessing';

    constructor(
        queueService: QueueService,
        queueScopeLimitsRegistry: QueueScopeLimitsRegistry,
        private readonly jobDependencies: ProcessAnalysisJobDependencies,
        private readonly analysisQueueAdmissionController: AnalysisQueueAdmissionController
    ) {
        super({
            queueService,
            scopeLimitsRegistry: queueScopeLimitsRegistry
        });
    }

    protected async process(payload: AnalysisQueueJobPayload): Promise<void> {
        await processAnalysisJob(payload, this.jobDependencies);
        await this.admitNextFrame(payload);
    }

    protected async failed(payload: AnalysisQueueJobPayload, reason: string): Promise<void> {
        await this.jobDependencies.daemonJobReporter.reportAnalysisFailed({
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
    resolve: singleton((): AnalysisWorker => new AnalysisWorker(getQueueService(), getQueueScopeLimitsRegistry(), {
        analysisDataStore: getAnalysisDataStore(),
        analysisEnvironment: getAnalysisEnvironment(),
        artifactUploadQueue: getArtifactUploadQueue(),
        daemonJobReporter: getDaemonJobReporter(),
        workflowRuntime: getWorkflowRuntime(),
        analysisProvenanceCollector: getAnalysisProvenanceCollector()
    }, getAnalysisQueueAdmissionController()))
};
