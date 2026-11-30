import { useCanvasAccessMode } from '@/modules/canvas/api/access/use-canvas-access-store';
import usePipelineAnalysis from '@/modules/canvas/hooks/use-pipeline-analysis';
import { mergeAtomPages } from '@/modules/canvas/utils/merge-atom-pages';
import { readCanvasAtoms } from '@/modules/trajectory/api/services/atoms-binary-request';
import { useEffect, useState } from 'react';
import type { GetAtomsResponse } from '@/modules/trajectory/api/services/trajectory-service';

// The most atoms the server returns in one request; a larger frame comes in several pages.
const ATOMS_PER_REQUEST = 5_000_000;

interface FrameAtomsParams {
    trajectoryId: string;
    analysisId?: string;
    timestep: number;
}

const fetchFrameAtoms = async (params: FrameAtomsParams): Promise<GetAtomsResponse> => {
    const first = await readCanvasAtoms({
        ...params,
        page: 1,
        limit: ATOMS_PER_REQUEST
    });
    if (first.totalPages <= 1) {
        return first;
    }

    const rest = await Promise.all(Array.from({ length: first.totalPages - 1 }, (_, index) => readCanvasAtoms({
        ...params,
        page: index + 2,
        limit: first.limit
    })));
    return mergeAtomPages([first, ...rest]);
};

// A column buffer is not an answer readable's cache keeps, so the frames read are kept here. A
// frame's atoms never change; only the last few are kept, as one can hold millions of atoms.
const KEPT_FRAMES = 3;
const frameAtoms = new Map<string, Promise<GetAtomsResponse>>();

const readFrameAtoms = (key: string, params: FrameAtomsParams): Promise<GetAtomsResponse> => {
    const kept = frameAtoms.get(key);
    if (kept) {
        frameAtoms.delete(key);
        frameAtoms.set(key, kept);
        return kept;
    }

    const read = fetchFrameAtoms(params);
    frameAtoms.set(key, read);
    read.catch(() => frameAtoms.delete(key));
    for (const oldest of frameAtoms.keys()) {
        if (frameAtoms.size <= KEPT_FRAMES) break;
        frameAtoms.delete(oldest);
    }
    return read;
};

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
    const mode = useCanvasAccessMode();
    const reads = enabled && analysis.isResolved && Boolean(trajectoryId) && timestep !== undefined;
    const key = reads ? `${mode}:${trajectoryId}:${analysis.analysisId ?? ''}:${timestep}` : null;
    const [settled, setSettled] = useState<{ key: string; atoms?: GetAtomsResponse } | null>(null);

    useEffect(() => {
        if (!key || !trajectoryId || timestep === undefined) return;
        let current = true;
        readFrameAtoms(key, { trajectoryId, analysisId: analysis.analysisId, timestep })
            .then((atoms) => {
                if (current) setSettled({ key, atoms });
            })
            // A frame that cannot be read leaves the selection without a mask and the editor without a count.
            .catch(() => {
                if (current) setSettled({ key });
            });
        return () => {
            current = false;
        };
    }, [analysis.analysisId, key, timestep, trajectoryId]);

    const isSettled = settled !== null && settled.key === key;
    return {
        atoms: isSettled ? settled.atoms : undefined,
        isLoading: (reads && !isSettled) || (enabled && !analysis.isResolved)
    };
};

export default useExpressionFrameAtoms;
