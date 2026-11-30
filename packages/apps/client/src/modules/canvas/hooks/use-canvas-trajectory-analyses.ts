import { useAnalysesByTrajectoryQuery } from '@/modules/analysis/hooks/queries';

// The page of a trajectory's analyses the canvas works from.
const CANVAS_ANALYSES_LIMIT = 100;

// The trajectory's analyses as the canvas lists them. The panel, the page and expression selection
// all read them from here, so they agree on which analyses exist: this is the list runs and
// deletions keep current.
const useCanvasTrajectoryAnalyses = (trajectoryId?: string, options?: { enabled?: boolean }) => (
    useAnalysesByTrajectoryQuery(
        {
            trajectoryId: trajectoryId ?? '',
            page: 1,
            limit: CANVAS_ANALYSES_LIMIT
        },
        { enabled: (options?.enabled ?? true) && Boolean(trajectoryId) }
    )
);

export default useCanvasTrajectoryAnalyses;
