import useCanvasRoute from '@/modules/trajectory/hooks/canvas-access/use-canvas-route';
import { isAccessDeniedError, resolveErrorTitle } from '@/shared/errors/core/report-error';
import { useQuery } from '@pollium/readable-react/query/useQuery';
import { simulationCellRoutes } from '@volt/contracts/modules/simulation-cell/routes';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import type { SimulationCell } from '@volt/contracts/modules/simulation-cell/domain';

interface UseSimulationCellParams {
    trajectoryId?: string;
    timestep?: number;
    enabled?: boolean;
};

interface UseSimulationCellResult {
    simulationCell: SimulationCell | null;
    isLoading: boolean;
    accessDenied: boolean;
    accessDeniedMessage: string | undefined;
};

// A frame's cell, from the canvas's route: the public twin when the canvas was opened from a link.
const useSimulationCell = ({
    trajectoryId,
    timestep,
    enabled = true
}: UseSimulationCellParams = {}): UseSimulationCellResult => {
    const endpoint = useCanvasRoute(simulationCellRoutes.getByTrajectory, trajectoryRoutes.canvasSimulationCell);
    const { data, loading, error } = useQuery(
        endpoint,
        enabled && trajectoryId && { path: { trajectoryId }, query: timestep === undefined ? {} : { timestep } },
        { retry: 2 }
    );

    const accessDenied = isAccessDeniedError(error);

    return {
        simulationCell: data ?? null,
        isLoading: loading && data === null,
        accessDenied,
        accessDeniedMessage: accessDenied ? resolveErrorTitle(error) : undefined
    };
};

export default useSimulationCell;
