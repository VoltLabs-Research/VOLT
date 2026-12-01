import { get, post, del } from '@pollium/readable-contracts/routing';
import type { PageOf } from '@pollium/readable-contracts/http';
import type {
    Analysis,
    AnalysisRecord,
    RetryFailedFramesResponse,
    AnalysisFrameLogResponse,
    ProvenanceRecord,
    ProvenanceReproduceResponse
} from './domain';
import type { AnalysisListQuery } from './http';

export const analysisRoutes = {
    listByTeamId: get<PageOf<Analysis>, AnalysisListQuery>('/api/teams/:teamId/analyses'),
    getFrameLog: get<AnalysisFrameLogResponse>('/api/teams/:teamId/analyses/:analysisId/logs/:timestep'),
    retryFailedFrames: post<void, RetryFailedFramesResponse>('/api/teams/:teamId/analyses/:analysisId/failed-frames/retries'),
    getById: get<AnalysisRecord>('/api/teams/:teamId/analyses/:analysisId'),
    remove: del('/api/teams/:teamId/analyses/:analysisId')
} as const;

export const provenanceRoutes = {
    query: get<PageOf<ProvenanceRecord>>('/api/teams/:teamId/provenance-records'),
    get: get<ProvenanceRecord>('/api/teams/:teamId/provenance-records/:provenanceId'),
    reproduce: get<ProvenanceReproduceResponse>('/api/teams/:teamId/provenance-records/:provenanceId/reproduction')
} as const;
