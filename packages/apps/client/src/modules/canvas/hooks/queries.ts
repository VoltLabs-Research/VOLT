import { useQuery } from '@pollium/readable-react/query/useQuery';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';

// The canvas reads its trajectory and its access through the public routes whatever its mode: the
// server answers a member of the trajectory's team as it answers a visitor of a public one.

export const useCanvasBootstrap = (trajectoryId?: string) => (
    useQuery(trajectoryRoutes.canvasBootstrap, trajectoryId && { path: { trajectoryId } }, { retry: 2 })
);

// The page asks again every time it opens, as a trajectory's frames grow while it uploads.
export const useCanvasTrajectory = (trajectoryId?: string) => (
    useQuery(trajectoryRoutes.canvasTrajectory, trajectoryId && { path: { trajectoryId } }, { fresh: true, retry: 2 })
);

// The trajectory the page already loaded, read without asking for it again.
export const useLoadedCanvasTrajectory = (trajectoryId?: string) => (
    useQuery(trajectoryRoutes.canvasTrajectory, trajectoryId && { path: { trajectoryId } }, { staleMs: Infinity }).data
);
