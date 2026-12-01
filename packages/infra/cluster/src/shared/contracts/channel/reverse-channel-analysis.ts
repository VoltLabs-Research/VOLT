import { JobStatus } from '@volt/contracts/modules/jobs/domain';
import type {
    AnalysisJobCompletionEvent,
    AnalysisJobProgressEvent,
    AnalysisJobProgressReport,
    AnalysisJobReport,
    AnalysisJobStatusEvent,
    AnalysisLogChunk,
    AnalysisLogChunkEvent,
    AnalysisProvenance,
    AnalysisProvenanceEvent,
    AnalysisStageStatusEvent,
    AnalysisStageStatusReport,
    DebugLogChunk,
    DebugLogChunkEvent
} from '@volt/contracts/modules/cluster/daemon-events';

type AnalysisJobCompletionPayload = AnalysisJobReport & { error?: string };

export const createAnalysisProvenanceMessage = (
    payload: AnalysisProvenance
): AnalysisProvenanceEvent => ({
    type: 'analysis-provenance',
    ...payload
});

export const createAnalysisJobStatusMessage = (
    payload: AnalysisJobReport
): AnalysisJobStatusEvent => ({
    type: 'analysis-job-status',
    ...payload,
    status: JobStatus.Running
});

export const createAnalysisJobStatusDedupeKey = (
    payload: Pick<AnalysisJobReport, 'jobId' | 'timestep'>
): string => {
    return `analysis.job-status:${payload.jobId}:running:${payload.timestep ?? 'none'}`;
};

export const createAnalysisJobCompletionMessage = (
    payload: AnalysisJobCompletionPayload
): AnalysisJobCompletionEvent => ({
    type: 'analysis-job-completion',
    ...payload,
    ...(payload.error !== undefined ? { error: payload.error } : {}),
    success: payload.error === undefined
});

export const createAnalysisStageStatusMessage = (
    payload: AnalysisStageStatusReport
): AnalysisStageStatusEvent => ({
    type: 'analysis-stage-status',
    ...payload
});

export const createAnalysisStageStatusDedupeKey = (
    payload: Pick<AnalysisStageStatusReport, 'jobId' | 'stageKey' | 'stageStatus' | 'timestep'>
): string => {
    return `analysis.stage-status:${payload.jobId}:${payload.stageKey}:${payload.stageStatus}:${payload.timestep ?? 'none'}`;
};

export const createAnalysisJobProgressMessage = (
    payload: AnalysisJobProgressReport
): AnalysisJobProgressEvent => ({
    type: 'analysis-job-progress',
    ...payload
});

export const createAnalysisJobCompletionDedupeKey = (
    payload: Pick<AnalysisJobReport, 'jobId' | 'timestep'> & { error?: string }
): string => {
    return `analysis.job-completion:${payload.jobId}:${payload.error ? 'failed' : 'completed'}:${payload.timestep ?? 'none'}`;
};

export const createAnalysisLogChunkMessage = (
    payload: AnalysisLogChunk
): AnalysisLogChunkEvent => ({
    type: 'analysis-log-chunk',
    ...payload
});

export const createDebugLogChunkMessage = (
    payload: DebugLogChunk
): DebugLogChunkEvent => ({
    type: 'debug-log-chunk',
    ...payload
});
