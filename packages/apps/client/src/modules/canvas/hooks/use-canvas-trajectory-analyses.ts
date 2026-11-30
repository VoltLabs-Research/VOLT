import { useCanvasAccessMode } from '@/modules/canvas/api/access/use-canvas-access-store';
import { useQuery } from '@pollium/readable-react/query/useQuery';
import { analysisRoutes } from '@volt/contracts/modules/analysis/routes';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';

import type { Analysis } from '@volt/contracts/modules/analysis/domain';

// The page of a trajectory's analyses the canvas works from.
export const CANVAS_ANALYSES_LIMIT = 100;

const NO_ANALYSES: Analysis[] = [];

// The trajectory's analyses as the canvas lists them. The panel, the page and expression selection
// all read them from here, so they agree on which analyses exist: this is the list runs and
// deletions keep current, and every reader shares its one request.
const useCanvasTrajectoryAnalyses = (trajectoryId?: string, options?: { enabled?: boolean }) => {
    const isPublic = useCanvasAccessMode() === 'public';
    const reads = (options?.enabled ?? true) && Boolean(trajectoryId);
    const query = { limit: CANVAS_ANALYSES_LIMIT };

    const team = useQuery(
        analysisRoutes.listByTeamId,
        reads && !isPublic && { query: { ...query, trajectoryId } },
        { retry: 2 }
    );
    const shared = useQuery(
        trajectoryRoutes.canvasAnalyses,
        reads && isPublic && { path: { trajectoryId }, query },
        { retry: 2 }
    );
    const { data, loading, error, reload } = isPublic ? shared : team;

    return {
        analyses: data?.items ?? NO_ANALYSES,
        isLoaded: data !== null,
        isLoading: loading && data === null,
        error,
        reload
    };
};

export default useCanvasTrajectoryAnalyses;
