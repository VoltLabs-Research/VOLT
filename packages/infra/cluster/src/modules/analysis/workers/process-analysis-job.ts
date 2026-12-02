import { createLifecycleStatusReporter } from '@shared/queues/create-status-reporter';
import { withJobLifecycle } from '@shared/queues/with-job-lifecycle';
import { createAnalysisExecutionLogSink } from '@shared/runtime/execution-log-streaming';
import { logAndSwallow } from '@shared/utilities/error-message';
import { AnalysisEnvironment, type AnalysisEnvironmentState } from '@modules/analysis/services/workflow/AnalysisEnvironment';
import { createAnalysisStageReporter } from '@modules/analysis/services/workflow/AnalysisStageReporter';
import { type AnalysisStageReportInput } from '@shared/contracts/types/analysis-stage-reporter';
import type { WorkflowRuntime } from '@modules/analysis/services/workflow/WorkflowRuntime';
import { readWorkflowTrace, type InlineWorkflowTraceNode } from '@modules/analysis/services/workflow/WorkflowWalker';
import { buildTraceLogSegments } from '@modules/analysis/services/workflow/trace-log-segments';
import type { AnalysisJobMetadata, AnalysisQueueJobPayload } from '@shared/contracts/types/http-analysis';
import type { AnalysisDataStore } from '@modules/analysis/services/AnalysisDataStore';
import type { ArtifactUploadQueue } from '@modules/plugin/services/artifacts/ArtifactUploadQueue';
import type { DaemonJobReporter } from '@modules/jobs/services/DaemonJobReporter';
import type { BaseAnalysisEventData } from '@modules/analysis/events/analysis-events';
import type { AnalysisProvenanceCollector } from '@modules/analysis/services/AnalysisProvenanceCollector';

export interface ProcessAnalysisJobDependencies {
    analysisDataStore: AnalysisDataStore;
    analysisEnvironment: AnalysisEnvironment;
    artifactUploadQueue: ArtifactUploadQueue;
    daemonJobReporter: DaemonJobReporter;
    workflowRuntime: WorkflowRuntime;
    analysisProvenanceCollector: AnalysisProvenanceCollector;
}

// What every report about the job names. Its failure is reported from this alone, since the worker
// that ran it may be gone.
export const analysisJobReportOf = (job: AnalysisQueueJobPayload): BaseAnalysisEventData => ({
    jobId: job.jobId,
    name: job.name,
    analysisId: job.analysisId,
    teamId: job.teamId,
    trajectoryId: job.trajectoryId,
    timestep: job.timestep
});

export const processAnalysisJob = async (
    payload: AnalysisQueueJobPayload,
    deps: ProcessAnalysisJobDependencies
): Promise<void> => {
    const job = payload;
    const metadata = job.metadata as AnalysisJobMetadata;
    if (!job.executionDataReference) {
        throw new Error(`Missing executionDataReference for analysis job ${job.jobId}`);
    }

    const jobStartedAt = Date.now();

    const executionData = await deps.analysisDataStore.get(job.executionDataReference, job.jobId);
    const { timestep } = job;

    const artifactUploadBatch = deps.artifactUploadQueue.createBatch({
        analysisId: executionData.identity.analysisId,
        analysisJobId: job.jobId,
        teamId: job.teamId,
        trajectoryId: executionData.identity.trajectoryId,
        timestep
    });

    const buildStatusReporter = createLifecycleStatusReporter<BaseAnalysisEventData>(
        {
            started: deps.daemonJobReporter.reportAnalysisStarted,
            completed: deps.daemonJobReporter.reportAnalysisCompleted
        },
        'analysis'
    );

    let runtime: AnalysisEnvironmentState | null = null;

    const statusPayload = analysisJobReportOf(job);
    const reportAnalysisStatus = buildStatusReporter(statusPayload);
    const stageReporter = createAnalysisStageReporter(deps.daemonJobReporter, statusPayload);

    const runStage = async <T>(
        stage: Omit<AnalysisStageReportInput, 'stageStatus'>,
        operation: () => Promise<T>
    ): Promise<T> => {
        await stageReporter.report({
            ...stage,
            stageStatus: 'running'
        });
        try {
            const result = await operation();
            await stageReporter.report({
                ...stage,
                stageStatus: 'completed'
            });
            return result;
        } catch (error) {
            await stageReporter.report({
                ...stage,
                stageStatus: 'failed',
                detail: error instanceof Error ? error.message : undefined
            });
            throw error;
        }
    };

    await withJobLifecycle(
        {
            reportStatus: reportAnalysisStatus,
            cleanup: async () => {
                if (runtime) {
                    await deps.analysisEnvironment.cleanup(runtime).catch(
                        logAndSwallow('warn', { jobId: job.jobId }, 'Post-job cleanup failed')
                    );
                }
                await artifactUploadBatch.cleanup().catch(
                    logAndSwallow('warn', { jobId: job.jobId }, 'Artifact upload batch cleanup failed')
                );
            }
        },
        async () => {
            const prepared = await runStage(
                {
                    stageKey: `${job.jobId}:prepare`,
                    label: 'Prepare timestep',
                    stageType: 'system'
                },
                () => deps.analysisEnvironment.prepare(executionData, metadata, timestep)
            );
            runtime = prepared;

            const emitExecutionTrace = async (
                trace: InlineWorkflowTraceNode[],
                success: boolean
            ): Promise<void> => {
                const segments = buildTraceLogSegments(trace, { success });
                if (segments.length === 0) {
                    return;
                }

                await deps.daemonJobReporter.reportAnalysisLogChunk({
                    analysisId: executionData.identity.analysisId,
                    jobId: job.jobId,
                    teamId: job.teamId,
                    trajectoryId: executionData.identity.trajectoryId,
                    timestep,
                    segments
                }).catch(
                    logAndSwallow('warn', {
                        jobId: job.jobId,
                        analysisId: executionData.identity.analysisId
                    }, 'Failed to report execution trace; trace segments were lost')
                );
            };

            let workflowOutcome: { trace: InlineWorkflowTraceNode[] };
            try {
                workflowOutcome = await runStage(
                    {
                        stageKey: `${job.jobId}:workflow`,
                        label: 'Execute workflow',
                        stageType: 'system'
                    },
                    () => deps.workflowRuntime.execute({
                        jobId: job.jobId,
                        executionData,
                        outputs: prepared.outputs,
                        dumpTarget: prepared.dumpTarget,
                        outputDir: prepared.outputDir,
                        timestep,
                        artifactUploadBatch,
                        stageReporter,
                        logSinkFactory: (context) => createAnalysisExecutionLogSink({
                            reporter: deps.daemonJobReporter,
                            jobId: job.jobId,
                            analysisId: executionData.identity.analysisId,
                            teamId: executionData.identity.teamId,
                            trajectoryId: executionData.identity.trajectoryId,
                            timesteps: context.timesteps,
                            metadata: {
                                nodeId: context.nodeId,
                                nodeType: context.nodeType,
                                pluginId: context.pluginId,
                                executionPath: context.executionPath
                            }
                        })
                    })
                );
            } catch (error) {
                await emitExecutionTrace(readWorkflowTrace(error) ?? [], false);
                throw error;
            }

            await emitExecutionTrace(workflowOutcome.trace, true);

            await deps.analysisProvenanceCollector.recordCompletion({
                executionData,
                metadata,
                startedAt: jobStartedAt,
                outputArtifactIds: []
            }).catch(logAndSwallow('warn', {
                jobId: job.jobId,
                analysisId: executionData.identity.analysisId
            }, 'Provenance recording failed'));

            await runStage(
                {
                    stageKey: `${job.jobId}:artifact-enqueue`,
                    label: 'Queue artifact uploads',
                    stageType: 'artifact-upload'
                },
                () => artifactUploadBatch.enqueue()
            );
        }
    );
};
