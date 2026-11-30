import { useCanvasAccessMode } from '@/modules/canvas/api/access/use-canvas-access-store';
import { usePipelineRunsQuery } from '@/modules/plugin/hooks/plugin/queries';

// The page of a trajectory's pipeline runs the canvas works from.
const PIPELINE_RUNS_PAGE_LIMIT = 50;

// The trajectory's pipeline runs as the canvas lists them; the panel and expression selection
// both read them from here. Public canvases list no runs.
const useCanvasPipelineRuns = (trajectoryId?: string, options?: { enabled?: boolean }) => {
    const listsRuns = useCanvasAccessMode() !== 'public';
    return usePipelineRunsQuery(
        {
            trajectoryId: trajectoryId ?? '',
            page: 1,
            limit: PIPELINE_RUNS_PAGE_LIMIT
        },
        { enabled: (options?.enabled ?? true) && listsRuns && Boolean(trajectoryId) }
    );
};

export default useCanvasPipelineRuns;
