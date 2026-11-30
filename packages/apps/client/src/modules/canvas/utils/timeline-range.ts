export const resolveRangedTimesteps = (
    timesteps: number[],
    rangeStart?: number,
    rangeEnd?: number
): number[] => {
    if (!timesteps.length) {
        return [];
    }

    const start = rangeStart ?? timesteps[0];
    const end = rangeEnd ?? timesteps[timesteps.length - 1];

    return timesteps.filter((timestep) => timestep >= start && timestep <= end);
};

// The timestep of `timesteps` closest to `value`, the earlier one on a tie.
export const nearestTimestep = (timesteps: number[], value: number): number | undefined => {
    let nearest: number | undefined;
    for (const timestep of timesteps) {
        if (nearest === undefined || Math.abs(timestep - value) < Math.abs(nearest - value)) {
            nearest = timestep;
        }
    }
    return nearest;
};

// `delta` places on from `current` through `timesteps`, held at either end. A current timestep
// that is not among them steps onto the nearest one instead, so every control enters the range
// the same way.
export const stepThroughTimesteps = (
    timesteps: number[],
    current: number | undefined,
    delta: number
): number | undefined => {
    if (!timesteps.length) {
        return undefined;
    }
    if (current === undefined) {
        return timesteps[0];
    }
    const index = timesteps.indexOf(current);
    if (index === -1) {
        return nearestTimestep(timesteps, current);
    }
    return timesteps[Math.min(timesteps.length - 1, Math.max(0, index + delta))];
};

// The frames playback shows from `current` on, wrapping past the end, at most `limit` of them.
export const resolvePlaybackSequence = (
    timesteps: number[],
    current: number | undefined,
    limit: number
): number[] => {
    if (!timesteps.length) {
        return [];
    }
    const first = current === undefined ? timesteps[0] : stepThroughTimesteps(timesteps, current, 0)!;
    const startIndex = timesteps.indexOf(first);
    return Array.from(
        { length: Math.min(limit, timesteps.length) },
        (_, offset) => timesteps[(startIndex + offset) % timesteps.length]
    );
};
