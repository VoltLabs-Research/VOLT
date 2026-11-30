import { useMemo } from 'react';
import { useCanvasTrajectoryQuery } from '@/modules/canvas/hooks/queries';
import { useEditorStore } from '@/modules/canvas/store/editor';
import { getFrameBoxBounds, getTrajectoryFrameByTimestep, hasFrameBoxBounds } from '@/modules/fractal/utils/frame-box-bounds';
import type { TimestepInfo } from '@volt/contracts/modules/trajectory/domain';

interface ExpressionFrameVariables {
    // OVITO's Frame: the position of the timestep among the trajectory's, from 0.
    frame: number;
    cellVolume: number;
}

// The volume of the frame's cell: |a · (b × c)| of its vectors, else that of its box.
const frameCellVolume = (frame: TimestepInfo): number => {
    const vectors = frame.simulationCell?.geometry?.cell_vectors;
    if (vectors?.length === 3 && vectors.every((vector) => vector.length === 3)) {
        const [a, b, c] = vectors;
        return Math.abs(
            a[0] * (b[1] * c[2] - b[2] * c[1])
            - a[1] * (b[0] * c[2] - b[2] * c[0])
            + a[2] * (b[0] * c[1] - b[1] * c[0])
        );
    }
    if (!hasFrameBoxBounds(frame)) return 0;
    const box = getFrameBoxBounds(frame);
    return (box.xhi - box.xlo) * (box.yhi - box.ylo) * (box.zhi - box.zlo);
};

// The Frame and CellVolume an expression sees at `timestep`, the same for the stage editor and
// the viewer. Reads the trajectory the canvas page already loaded.
const useExpressionFrameVariables = (trajectoryId: string | undefined, timestep: number | undefined): ExpressionFrameVariables => {
    const trajectoryTimesteps = useEditorStore((state) => state.trajectoryTimesteps);
    const { data: trajectory } = useCanvasTrajectoryQuery(
        { trajectoryId: trajectoryId ?? '' },
        { enabled: false }
    );

    return useMemo(() => {
        const frameInfo = getTrajectoryFrameByTimestep(trajectory, timestep);
        return {
            frame: timestep === undefined ? 0 : Math.max(0, trajectoryTimesteps.indexOf(timestep)),
            cellVolume: frameInfo ? frameCellVolume(frameInfo) : 0
        };
    }, [timestep, trajectory, trajectoryTimesteps]);
};

export default useExpressionFrameVariables;
