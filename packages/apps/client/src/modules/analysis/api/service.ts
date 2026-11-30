import { call } from '@pollium/readable-react/http/call';
import { analysisRoutes } from '@volt/contracts/modules/analysis/routes';

import type { PageOf } from '@pollium/readable-contracts/http';
import type { Analysis } from '@volt/contracts/modules/analysis/domain';
import type { RetryFailedFramesResponse } from '@volt/contracts/modules/analysis/domain';

export interface GetAnalysesByTrajectoryParams {
    trajectoryId: string;
    page: number;
    limit: number;
}

export interface GetAnalysesParams {
    page: number;
    limit: number;
    search?: string;
}

type AnalysisLogStream = 'stdout' | 'stderr' | 'system';
export type AnalysisFrameLogStatus = 'pending' | 'running' | 'completed' | 'failed';

export interface AnalysisLogSegment {
    stream: AnalysisLogStream;
    text: string;
    occurredAt: string;
    nodeId?: string;
    nodeType?: string;
    nodeLabel?: string;
    pluginId?: string;
    executionPath?: string[];
}

export interface GetAnalysisFrameLogParams {
    analysisId: string;
    timestep: number;
    afterCursor?: string;
}

export interface GetAnalysisFrameLogResponse {
    analysisId: string;
    timestep: number;
    status: AnalysisFrameLogStatus;
    sealed: boolean;
    truncated: boolean;
    nextCursor: string | null;
    segments: AnalysisLogSegment[];
}

export interface RetryFailedFramesParams {
    analysisId: string;
}

interface DeleteAnalysisParams {
    analysisId: string;
}

// The calls the canvas data access and the analysis caches make; both still run on react-query.
const analysisService = {
    getAll: ({ page, limit, search }: GetAnalysesParams): Promise<PageOf<Analysis>> => (
        call(analysisRoutes.listByTeamId, { query: { page, limit, ...(search ? { search } : {}) } })
    ),
    getByTrajectoryId: ({ trajectoryId, page, limit }: GetAnalysesByTrajectoryParams): Promise<PageOf<Analysis>> => (
        call(analysisRoutes.listByTeamId, { query: { trajectoryId, page, limit } })
    ),
    delete: ({ analysisId }: DeleteAnalysisParams): Promise<void> => (
        call(analysisRoutes.remove, { path: { analysisId } })
    ),
    retryFailedFrames: ({ analysisId }: RetryFailedFramesParams): Promise<RetryFailedFramesResponse> => (
        call(analysisRoutes.retryFailedFrames, { path: { analysisId } })
    ),
    getFrameLog: ({ analysisId, timestep, afterCursor }: GetAnalysisFrameLogParams): Promise<GetAnalysisFrameLogResponse> => (
        call(analysisRoutes.getFrameLog, {
            path: { analysisId, timestep },
            query: afterCursor === undefined ? {} : { afterCursor }
        }) as Promise<GetAnalysisFrameLogResponse>
    )
};

export default analysisService;
