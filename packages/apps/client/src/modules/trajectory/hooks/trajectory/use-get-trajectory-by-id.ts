import { useQuery } from '@pollium/readable-react/query/useQuery';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import type { TrajectoryWithFrames } from '@volt/contracts/modules/trajectory/domain';

interface UseGetTrajectoryByIdParams {
    trajectoryId?: string;
    enabled?: boolean;
}

interface UseGetTrajectoryByIdResult {
    trajectory: TrajectoryWithFrames | null;
}

// Asked again on every mount: the frames grow while a trajectory is processed. Readable never
// retries a 403, so access denied answers at once.
export default function useGetTrajectoryById(params: UseGetTrajectoryByIdParams = {}): UseGetTrajectoryByIdResult {
    const { trajectoryId, enabled = true } = params;

    const { data } = useQuery(
        trajectoryRoutes.get,
        trajectoryId ? { path: { trajectoryId } } : null,
        { enabled, fresh: true, retry: 2 }
    );

    return { trajectory: data };
}
