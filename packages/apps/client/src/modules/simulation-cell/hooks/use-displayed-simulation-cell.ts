import { useMemo } from 'react';
import useSimulationCell from '@/modules/simulation-cell/hooks/use-simulation-cell';
import { useCellDisplayStore } from '@/modules/fractal/store/use-cell-display-store';
import type { CellPbc } from '@/modules/fractal/utils/cell-wireframe';
import type { SimulationCell } from '@volt/contracts/modules/simulation-cell/domain';

interface CellBoundingBox {
    width: number;
    length: number;
    height: number;
}

interface DisplayedSimulationCell {
    // The cell the trajectory stores for the frame.
    cell: SimulationCell | null;
    // What is drawn and listed: the user's edit when there is one, else the stored cell.
    cellVectors?: number[][];
    cellOrigin?: number[];
    pbc?: CellPbc;
    boundingBox?: CellBoundingBox;
    isEdited: boolean;
    isLoading: boolean;
    accessDenied: boolean;
    accessDeniedMessage: string | undefined;
}

// The extent along x, y and z of the box the three vectors span, as the stored cell measures it.
const spannedBoundingBox = (vectors: number[][]): CellBoundingBox => {
    const extent = (axis: number) => vectors.reduce((sum, vector) => sum + Math.abs(vector[axis] ?? 0), 0);
    return {
        width: extent(0),
        length: extent(1),
        height: extent(2)
    };
};

// The simulation cell of a frame as the canvas shows it, the same for the viewer's wireframe and
// the Simulation Cell tab: one request, with the user's edit applied in one place.
const useDisplayedSimulationCell = (trajectoryId: string | undefined, timestep: number | undefined): DisplayedSimulationCell => {
    const { simulationCell, isLoading, accessDenied, accessDeniedMessage } = useSimulationCell({
        trajectoryId,
        timestep,
        enabled: Boolean(trajectoryId)
    });
    const cellOverride = useCellDisplayStore((state) => (
        trajectoryId ? state.cellOverrides[trajectoryId] : undefined
    ));

    return useMemo(() => {
        const geometry = simulationCell?.geometry;
        const cellVectors = cellOverride?.cellVectors ?? geometry?.cell_vectors;
        return {
            cell: simulationCell,
            cellVectors,
            cellOrigin: cellOverride?.cellOrigin ?? geometry?.cell_origin,
            pbc: cellOverride?.pbc ?? geometry?.periodic_boundary_conditions,
            boundingBox: cellOverride
                ? spannedBoundingBox(cellOverride.cellVectors)
                : simulationCell?.boundingBox ?? (cellVectors ? spannedBoundingBox(cellVectors) : undefined),
            isEdited: Boolean(cellOverride),
            isLoading,
            accessDenied,
            accessDeniedMessage
        };
    }, [accessDenied, accessDeniedMessage, cellOverride, isLoading, simulationCell]);
};

export default useDisplayedSimulationCell;
