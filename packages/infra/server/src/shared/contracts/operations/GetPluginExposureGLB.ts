import type { RawResponse } from '@pollium/readable/http/responses';

export interface GetPluginExposureGLBInput {
    teamId: string;
    trajectoryId: string;
    analysisId: string;
    exposureId: string;
    timestep: string;
}

export type GetPluginExposureGLBOutput = RawResponse;
