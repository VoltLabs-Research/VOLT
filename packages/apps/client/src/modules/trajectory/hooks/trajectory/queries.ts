import { isTrajectoryCompleted } from '@/modules/trajectory/utils/trajectory-status';
import { buildKeys } from '@/shared/query/query-keys';
import { createQuery } from '@/shared/query/create-query';
import { useCanvasAccessMode, useCanvasDataAccess, withAccessMode, currentCanvasDataAccess, currentAccessKey } from '@/modules/canvas/api/access/use-canvas-access-store';
import { call } from '@pollium/readable-react/http/call';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import { useInfiniteQuery } from '@tanstack/react-query';
import type { GetAtomsInput, GetAtomsResponse } from '../../api/services/trajectory-service';
import type { Trajectory } from '@volt/contracts/modules/trajectory/domain';

// What other modules still read through react-query: the canvas's atoms, and the plugin debugger's
// trajectories. The trajectory module itself reads trajectoryRoutes with readable-react.

const BASE_KEY = 'trajectory';

// The debugger lists every processed trajectory of the team in one select.
const DEBUG_TRAJECTORIES_LIMIT = 100;

interface TrajectoryQueryOptions {
    enabled?: boolean;
}

interface TrajectoryAtomsInfiniteParams extends Omit<GetAtomsInput, 'page'> {
    limit: number;
}

const KEYS = buildKeys<{
    detail: string;
    debug: void;
    simulationGrid: void;
    preview: { trajectoryId: string };
    atoms: GetAtomsInput;
    atomsInfinite: void;
    list: void;
}>(BASE_KEY);

export const useTrajectoryByIdQuery = createQuery(KEYS.detail, (trajectoryId: string) => (
    call(trajectoryRoutes.get, { path: { trajectoryId } })
));

export const debugTrajectoriesQuery = createQuery(KEYS.debug, async (): Promise<Trajectory[]> => {
    const result = await call(trajectoryRoutes.list, { query: { limit: DEBUG_TRAJECTORIES_LIMIT } });

    // The listing carries a frame summary, not the frames themselves: those come from the trajectory detail.
    return result.items.filter(
        (trajectory: Trajectory) => isTrajectoryCompleted(trajectory.status)
            && (trajectory.framesCount ?? 0) > 0
    );
});

const getAtomsWithAccess = (params: GetAtomsInput) => {
    return currentCanvasDataAccess().getAtoms(params);
};
const getAtomsKey = (params: GetAtomsInput) => currentAccessKey(KEYS.atoms(params));
export const trajectoryAtomsQuery = createQuery(getAtomsKey, getAtomsWithAccess);

// The jobs drawer still names these; the trajectory module refreshes through ./refresh.
export const TRAJECTORY_QUERY_KEYS = {
    trajectories: KEYS.list,
    simulationGrid: KEYS.simulationGrid,
    preview: KEYS.preview
} as const;

export const useTrajectoryAtomsInfiniteQuery = (
    params: TrajectoryAtomsInfiniteParams,
    options?: TrajectoryQueryOptions
) => {
    const mode = useCanvasAccessMode();
    const dataAccess = useCanvasDataAccess();

    return useInfiniteQuery({
        ...options,
        queryKey: withAccessMode(mode, [...KEYS.atomsInfinite(), params]),
        queryFn: ({ pageParam }) => dataAccess.getAtoms({
            ...params,
            page: pageParam
        }),
        initialPageParam: 1,
        getNextPageParam: (lastPage: GetAtomsResponse) => {
            if (lastPage.page < lastPage.totalPages) {
                return lastPage.page + 1;
            }

            return undefined;
        },
        enabled: options?.enabled ?? true
    });
};
