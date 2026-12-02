import { MODEL_OBJECT_SUFFIX } from '@shared/utilities/model-stream';
import { DEFAULT_ANALYSIS_ID } from '@modules/trajectory/services/trajectory/TrajectoryAnalysis';

const TRAJECTORY_DUMP_ZSTD_EXTENSION = '.dump.zst';

export const buildTrajectoryDumpObjectName = (trajectoryId: string, timestep: string | number): string => (
    `trajectory-${trajectoryId}/timestep-${timestep}${TRAJECTORY_DUMP_ZSTD_EXTENSION}`
);

// Where the models made from one frame (color coding, particle filters) are kept.
export const buildSceneModelPrefix = (
    trajectoryId: string,
    analysisId: string | undefined,
    timestep: string | number
): string => `trajectory-${trajectoryId}/analysis-${analysisId || DEFAULT_ANALYSIS_ID}/glb/${timestep}`;

export const buildTrajectoryGlbObjectName = (trajectoryId: string, timestep: string | number): string => (
    `trajectory-${trajectoryId}/timestep-${timestep}${MODEL_OBJECT_SUFFIX}`
);
