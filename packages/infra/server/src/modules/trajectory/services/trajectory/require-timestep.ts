import { TrajectoryErrors } from '@volt/contracts/modules/trajectory/errors';

export const requireTimestep = (timestep: string): string => {
    const value = String(timestep ?? '').trim();
    if (!value || !Number.isFinite(Number(value))) {
        throw TrajectoryErrors.InvalidTimestep();
    }

    return value;
};
