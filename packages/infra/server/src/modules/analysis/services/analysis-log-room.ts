import { browserRealtime } from '@modules/socket/services/browser-channel';
import type {
    AnalysisExecutionLogSegment,
    AnalysisFrameLogStatus
} from '@shared/contracts/types/AnalysisFrameLog';

export const ANALYSIS_LOG_EVENTS = {
    SUBSCRIBE: 'subscribe_to_analysis_log',
    UNSUBSCRIBE: 'unsubscribe_from_analysis_log',
    CHUNK: 'analysis-log:chunk'
} as const;

export interface AnalysisLogChunk {
    analysisId: string;
    timestep: number;
    cursor: string | null;
    segments: AnalysisExecutionLogSegment[];
    sealed: boolean;
    status: AnalysisFrameLogStatus;
    truncated: boolean;
}

export const analysisLogRoom = (analysisId: string, timestep: number): string => `analysis-log:${analysisId}:${timestep}`;

// The daemon's log lands on the instance it is connected to; the tabs watching the frame may be on any.
export const emitAnalysisLogChunk = (chunk: AnalysisLogChunk): void => {
    void browserRealtime.toRoom(analysisLogRoom(chunk.analysisId, chunk.timestep), ANALYSIS_LOG_EVENTS.CHUNK, chunk);
};
