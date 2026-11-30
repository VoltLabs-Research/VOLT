import type { BoxBounds } from '@volt/contracts/modules/trajectory/domain';
import type { Trajectory } from '@volt/contracts/modules/trajectory/domain';
import type { TimestepInfo, TrajectoryFrameSimulationCell } from '@volt/contracts/modules/trajectory/domain';

const getSimulationCellBoxBounds = (simulationCell?: TrajectoryFrameSimulationCell): BoxBounds | undefined => {
    if (!simulationCell) {
        return undefined;
    }

    const { boundingBox, geometry } = simulationCell;
    const cellOrigin = geometry?.cell_origin;

    if (!boundingBox || !cellOrigin || cellOrigin.length !== 3) {
        return undefined;
    }

    const [xlo, ylo, zlo] = cellOrigin;

    return {
        xlo,
        xhi: xlo + boundingBox.width,
        ylo,
        yhi: ylo + boundingBox.length,
        zlo,
        zhi: zlo + boundingBox.height
    };
};

export const getFrameBoxBounds = (frame: TimestepInfo): BoxBounds => {
    const simulationCellBoxBounds = getSimulationCellBoxBounds(frame.simulationCell);

    if (simulationCellBoxBounds) {
        return simulationCellBoxBounds;
    }

    throw new Error(`Frame ${frame.timestep} is missing canonical box bounds.`);
};

export const hasFrameBoxBounds = (frame: TimestepInfo): boolean => {
    return Boolean(getSimulationCellBoxBounds(frame.simulationCell));
};

export const getTrajectoryFrameByTimestep = (
    trajectory: Pick<Trajectory, 'frames'> | null | undefined,
    currentTimestep: number | undefined
): TimestepInfo | undefined => {
    if (!trajectory || currentTimestep === undefined) {
        return undefined;
    }

    // Only a single trajectory's answer carries its frames.
    return trajectory.frames?.find((frame: TimestepInfo) => frame.timestep === currentTimestep);
};
