import { singleton } from '@shared/utilities/singleton';
import { getAnalysisDataStore } from '@modules/analysis/services/AnalysisDataStore';
import { getAnalysisQueueAdmissionController } from '@modules/analysis/services/AnalysisQueueAdmissionController';
import { ANALYSIS_QUEUE_NAME } from '@core/constants/queue-names';
import { serializeDaemonTraceContext } from '@shared/observability/daemon-instrumentation';
import { compressSerializedAnalysisExecutionData, serializeAnalysisExecutionData } from '@shared/utilities/analysis-execution-data';
import { WorkflowEngine, getWorkflowEngine } from '@modules/analysis/services/workflow/WorkflowEngine';
import type { AnalysisQueueAdmissionController } from '@modules/analysis/services/AnalysisQueueAdmissionController';
import { planAnalysisWorkflow } from '@modules/analysis/services/plan-analysis-workflow';
import type { AnalysisStartRequestWithTrace } from '@shared/contracts/types/http-analysis';
import type { AnalysisDataStore } from '@modules/analysis/services/AnalysisDataStore';
import type { QueuedAnalysisJobNotification } from '@volt/contracts/modules/cluster/daemon-events';
import type { AnalysisStartResponse } from '@volt/contracts/modules/analysis/daemon';

export class AnalysisDispatcher {
    constructor(
        private readonly workflowEngine: WorkflowEngine,
        private readonly analysisDataStore: AnalysisDataStore,
        private readonly analysisQueueAdmissionController: AnalysisQueueAdmissionController
    ) {}

    async startAnalysis(input: AnalysisStartRequestWithTrace): Promise<AnalysisStartResponse> {
        const serializedTraceContext = serializeDaemonTraceContext(input.traceContext);

        const { executionData, jobs } = await planAnalysisWorkflow({
            input,
            workflowEngine: this.workflowEngine,
            serializedTraceContext
        });

        const serializedExecutionData = serializeAnalysisExecutionData(executionData);
        const executionDataCompressed = await compressSerializedAnalysisExecutionData(serializedExecutionData);
        const executionDataReference = await this.analysisDataStore.store(executionData, {
            serializedPayload: serializedExecutionData,
            compressedPayload: executionDataCompressed
        });
        const queuedPayloads = jobs.map((job) => ({
            ...job,
            executionDataReference
        }));

        const admission = await this.analysisQueueAdmissionController.enqueueInitialJobs(queuedPayloads);

        return {
            queued: true,
            totalJobs: jobs.length,
            jobs: admission.queuedJobs.map((job): QueuedAnalysisJobNotification => ({
                jobId: job.jobId,
                name: job.name,
                teamId: job.teamId,
                timestep: job.timestep,
                trajectoryId: input.trajectoryId,
                analysisId: input.analysisId,
                queueType: ANALYSIS_QUEUE_NAME
            }))
        };
    }
}

export const getAnalysisDispatcher = singleton((): AnalysisDispatcher => new AnalysisDispatcher(getWorkflowEngine(), getAnalysisDataStore(), getAnalysisQueueAdmissionController()));
