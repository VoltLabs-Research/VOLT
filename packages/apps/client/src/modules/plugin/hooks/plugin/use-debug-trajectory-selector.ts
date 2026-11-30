import { isTrajectoryCompleted } from '@/modules/trajectory/utils/trajectory-status';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import { useQuery } from '@pollium/readable-react/query/useQuery';
import type { PageOf } from '@pollium/readable-contracts/http';
import type { Trajectory } from '@volt/contracts/modules/trajectory/domain';
import { applySearchParamUpdates } from '@/shared/ui/hooks/use-search-params';
import { useCallback, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';

const DEBUG_TRAJECTORY_PARAM = 'debugTrajectory';
const DEBUG_TIMESTEP_PARAM = 'debugTimestep';

// Readable's page cap; a debug run picks one of the team's recent trajectories.
const DEBUG_TRAJECTORIES_LIMIT = 100;
const DEBUG_TRAJECTORIES_TARGET = { query: { limit: DEBUG_TRAJECTORIES_LIMIT } };

// The listing carries a frame summary, not the frames themselves: those come from the trajectory detail.
const selectDebuggable = (page: PageOf<Trajectory>): Trajectory[] => page.items.filter(
    (trajectory) => isTrajectoryCompleted(trajectory.status) && (trajectory.framesCount ?? 0) > 0
);

const readSelectedTimestep = (value: string | null): number | null => {
    if (!value) {
        return null;
    }

    const parsedValue = Number(value);
    return Number.isFinite(parsedValue) ? parsedValue : null;
};

const useDebugTrajectorySelector = () => {
    const [searchParams, setSearchParams] = useSearchParams();
    const trajectoryQuery = useQuery(trajectoryRoutes.list, DEBUG_TRAJECTORIES_TARGET, { select: selectDebuggable });

    const selectedTrajectoryId = searchParams.get(DEBUG_TRAJECTORY_PARAM) || null;
    const selectedTimestepParam = searchParams.get(DEBUG_TIMESTEP_PARAM);
    const selectedTimestep = readSelectedTimestep(selectedTimestepParam);
    const trajectoriesData = trajectoryQuery.data;
    const trajectories = useMemo(() => trajectoriesData ?? [], [trajectoriesData]);

    // The listing has no frames, so the selected trajectory's frames come from its detail.
    const trajectoryDetailQuery = useQuery(
        trajectoryRoutes.get,
        selectedTrajectoryId ? { path: { trajectoryId: selectedTrajectoryId } } : null
    );

    const updateSearchParams = useCallback((updates: Record<string, string | number | boolean | null | undefined>, replace = false) => {
        setSearchParams((prev) => applySearchParamUpdates(prev, updates), { replace });
    }, [setSearchParams]);

    const selectedTrajectory = useMemo(() => {
        return trajectories.find((trajectory) => trajectory._id === selectedTrajectoryId) || null;
    }, [trajectories, selectedTrajectoryId]);

    const trajectoryDetail = trajectoryDetailQuery.data;
    const frames = useMemo(() => {
        if (!selectedTrajectory || trajectoryDetail?._id !== selectedTrajectory._id) {
            return [];
        }

        return trajectoryDetail.frames ?? [];
    }, [selectedTrajectory, trajectoryDetail]);

    const setSelectedTrajectory = useCallback((trajectoryId: string | null) => {
        updateSearchParams({
            [DEBUG_TRAJECTORY_PARAM]: trajectoryId,
            [DEBUG_TIMESTEP_PARAM]: null
        });
    }, [updateSearchParams]);

    const setSelectedTimestep = useCallback((timestep: number | null) => {
        updateSearchParams({
            [DEBUG_TIMESTEP_PARAM]: timestep
        });
    }, [updateSearchParams]);

    // Drop a trajectory from the URL only once the listing has loaded without it.
    const isTrajectoryListReady = trajectoryQuery.data !== null;
    useEffect(() => {
        if (!selectedTrajectoryId || !isTrajectoryListReady) {
            return;
        }

        if (!selectedTrajectory) {
            updateSearchParams({
                [DEBUG_TRAJECTORY_PARAM]: null,
                [DEBUG_TIMESTEP_PARAM]: null
            }, true);
        }
    }, [isTrajectoryListReady, selectedTrajectory, selectedTrajectoryId, updateSearchParams]);

    // Likewise, drop a timestep only once the selected trajectory's frames have loaded without it.
    const areFramesReady = trajectoryDetail?._id === selectedTrajectoryId;
    useEffect(() => {
        if (!selectedTimestepParam) {
            return;
        }

        if (selectedTimestep === null) {
            updateSearchParams({ [DEBUG_TIMESTEP_PARAM]: null }, true);
            return;
        }

        if (!areFramesReady) {
            return;
        }

        const hasSelectedFrame = frames.some((frame) => frame.timestep === selectedTimestep);
        if (!hasSelectedFrame) {
            updateSearchParams({ [DEBUG_TIMESTEP_PARAM]: null }, true);
        }
    }, [areFramesReady, frames, selectedTimestep, selectedTimestepParam, updateSearchParams]);

    return {
        trajectories,
        frames,
        selectedTrajectory,
        selectedTrajectoryId,
        selectedTimestep,
        setSelectedTrajectory,
        setSelectedTimestep,
        isLoading: trajectoryQuery.loading && trajectoryQuery.data === null,
        areFramesLoading: trajectoryDetailQuery.loading && trajectoryDetail?._id !== selectedTrajectoryId
    };
};

export default useDebugTrajectorySelector;
