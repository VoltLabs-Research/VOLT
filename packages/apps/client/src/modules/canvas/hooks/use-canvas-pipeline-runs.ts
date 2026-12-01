import { useCanvasAccessMode } from '@/modules/canvas/api/access/use-canvas-access-store';
import { useQuery } from '@pollium/readable-react/query/useQuery';
import { pluginRoutes } from '@volt/contracts/modules/plugin/routes';

import type { PipelineRun } from '@volt/contracts/modules/plugin/pipeline-run';

// The page of a trajectory's pipeline runs the canvas works from.
const PIPELINE_RUNS_PAGE_LIMIT = 50;

const NO_RUNS: PipelineRun[] = [];

// The trajectory's pipeline runs as the canvas lists them; the panel and expression selection
// both read them from here. Public canvases list no runs.
const useCanvasPipelineRuns = (trajectoryId?: string, options?: { enabled?: boolean }) => {
    const listsRuns = useCanvasAccessMode() !== 'public';
    const reads = (options?.enabled ?? true) && listsRuns && Boolean(trajectoryId);
    const { data, loading, error } = useQuery(
        pluginRoutes.listPipelineRuns,
        reads && { path: { trajectoryId }, query: { limit: PIPELINE_RUNS_PAGE_LIMIT } }
    );

    return {
        runs: data?.items ?? NO_RUNS,
        isLoaded: data !== null,
        isLoading: loading && data === null,
        error
    };
};

export default useCanvasPipelineRuns;
