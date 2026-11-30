import { currentAccessKey, currentCanvasDataAccess } from '@/modules/canvas/api/access/use-canvas-access-store';
import usePipelineAnalysis from '@/modules/canvas/hooks/use-pipeline-analysis';
import { mergeAtomPages } from '@/modules/canvas/utils/merge-atom-pages';
import { createQuery } from '@/shared/query/create-query';
import type { GetAtomsResponse } from '@/modules/trajectory/api/services/trajectory-service';

// The most atoms the server returns in one request; a larger frame comes in several pages.
const ATOMS_PER_REQUEST = 5_000_000;

interface FrameAtomsParams {
    trajectoryId: string;
    analysisId?: string;
    timestep: number;
}

const fetchFrameAtoms = async (params: FrameAtomsParams): Promise<GetAtomsResponse> => {
    const access = currentCanvasDataAccess();
    const first = await access.getAtoms({
        ...params,
        page: 1,
        limit: ATOMS_PER_REQUEST
    });
    if (first.totalPages <= 1) {
        return first;
    }

    const rest = await Promise.all(Array.from({ length: first.totalPages - 1 }, (_, index) => access.getAtoms({
        ...params,
        page: index + 2,
        limit: first.limit
    })));
    return mergeAtomPages([first, ...rest]);
};

const frameAtomsQuery = createQuery(
    (params: FrameAtomsParams) => currentAccessKey(['canvas', 'expression-frame-atoms', params] as const),
    fetchFrameAtoms
);

interface UseExpressionFrameAtomsParams {
    trajectoryId?: string;
    // The pipeline whose stages read the atoms; the one on screen when left out.
    pipelineKey?: string;
    timestep?: number;
    enabled?: boolean;
}

// Every atom of the frame, with the per-atom properties of the analysis the expression reads, in
// one request that the stage editor's live count and the applied selection share: both resolve
// the same analysis and ask with the same key, so the frame is fetched once and kept, since a
// frame's atoms do not change.
const useExpressionFrameAtoms = ({
    trajectoryId,
    pipelineKey,
    timestep,
    enabled = true
}: UseExpressionFrameAtomsParams) => {
    const analysis = usePipelineAnalysis({
        trajectoryId,
        pipelineKey,
        enabled
    });
    const query = frameAtomsQuery(
        {
            trajectoryId: trajectoryId ?? '',
            analysisId: analysis.analysisId,
            timestep: timestep ?? 0
        },
        {
            enabled: enabled && analysis.isResolved && Boolean(trajectoryId) && timestep !== undefined,
            staleTime: Infinity
        }
    );

    return {
        atoms: query.data,
        isLoading: query.isLoading || (enabled && !analysis.isResolved)
    };
};

export default useExpressionFrameAtoms;
