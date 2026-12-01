import type { Analysis } from '@volt/contracts/modules/analysis/domain';
import type { Trajectory } from '@volt/contracts/modules/trajectory/domain';

export const ANALYSIS_EXECUTION_METADATA_KEY = '__voltExecution';

interface AnalysisExecutionMetadata {
    selectedTimesteps?: number[];
}

type AnalysisConfigWithExecutionMetadata = Analysis['config'] & {
    [ANALYSIS_EXECUTION_METADATA_KEY]?: AnalysisExecutionMetadata;
};

export const readAnalysisExecutionMetadata = (
    config: Analysis['config'] | undefined
): AnalysisExecutionMetadata | undefined => {
    return (config as AnalysisConfigWithExecutionMetadata | undefined)?.[ANALYSIS_EXECUTION_METADATA_KEY];
};

export const extractTrajectoryTimesteps = (trajectory?: Trajectory | null): number[] => {
    if (!trajectory) {
        return [];
    }

    return Array.from(new Set(
        (trajectory.frames ?? []).map((frame) => frame.timestep)
    )).sort((left, right) => left - right);
};

export const getNearestTimestep = (
    currentTimestep: number | undefined,
    availableTimesteps: number[]
): number | undefined => {
    if (!availableTimesteps.length) {
        return undefined;
    }

    if (currentTimestep === undefined) {
        return availableTimesteps[0];
    }

    if (availableTimesteps.includes(currentTimestep)) {
        return currentTimestep;
    }

    return availableTimesteps.reduce((nearest, timestep) => {
        if (Math.abs(timestep - currentTimestep) < Math.abs(nearest - currentTimestep)) {
            return timestep;
        }

        return nearest;
    }, availableTimesteps[0]);
};

export const normalizeSelectedTimesteps = (
    selectedTimesteps: number[] | undefined,
    availableTimesteps: number[]
): number[] | undefined => {
    if (!selectedTimesteps?.length || !availableTimesteps.length) {
        return undefined;
    }

    const availableTimestepsSet = new Set(availableTimesteps);
    const sanitizedTimesteps = Array.from(
        new Set(selectedTimesteps.filter((timestep) => availableTimestepsSet.has(timestep)))
    ).sort((left, right) => left - right);

    if (!sanitizedTimesteps.length || sanitizedTimesteps.length === availableTimesteps.length) {
        return undefined;
    }

    return sanitizedTimesteps;
};

export const getSelectedTimestepsForAnalysis = (
    analysis: Analysis | undefined,
    trajectoryTimesteps: number[]
): number[] | undefined => {
    return normalizeSelectedTimesteps(
        readAnalysisExecutionMetadata(analysis?.config)?.selectedTimesteps,
        trajectoryTimesteps
    );
};

// The timestep to show an analysis at: the current one when the analysis covers it, else the
// nearest frame it does. `analysisTimesteps` undefined means it covers every frame.
export const resolveTimestepForAnalysis = (
    analysisTimesteps: number[] | undefined,
    currentTimestep: number | undefined
): number | undefined => {
    if (!analysisTimesteps || (currentTimestep !== undefined && analysisTimesteps.includes(currentTimestep))) {
        return currentTimestep;
    }
    return getNearestTimestep(currentTimestep, analysisTimesteps);
};
