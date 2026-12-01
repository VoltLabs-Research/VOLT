import { useMemo } from 'react';
import { useCanvasAccessMode } from '@/modules/canvas/api/access/use-canvas-access-store';
import useCanvasPipelineRuns from '@/modules/canvas/hooks/use-canvas-pipeline-runs';
import useCanvasTrajectoryAnalyses from '@/modules/canvas/hooks/use-canvas-trajectory-analyses';
import useCanvasUrlState from '@/modules/canvas/hooks/use-canvas-url-state';
import { pipelineRunIdOf, useCanvasPipelineStore } from '@/modules/canvas/store/canvas-pipeline';
import { useEditorStore } from '@/modules/canvas/store/editor';
import { getSelectedTimestepsForAnalysis } from '@/modules/canvas/utils/selected-timestep-analysis';
import { AnalysisStatus, normalizeCanvasAnalysisStatus } from '@/modules/canvas/utils/analysis-status';
import type { Analysis } from '@volt/contracts/modules/analysis/domain';
import type { PipelineRun } from '@volt/contracts/modules/plugin/pipeline-run';

interface UsePipelineAnalysisParams {
    trajectoryId?: string;
    // The pipeline the stages belong to; the one on screen when left out.
    pipelineKey?: string;
    enabled?: boolean;
}

interface PipelineAnalysis {
    analysisId?: string;
    // False while the pipeline's run is still loading, so nothing is fetched for a guess.
    isResolved: boolean;
}

const RESOLVED_WITHOUT_ANALYSIS: PipelineAnalysis = {
    analysisId: undefined,
    isResolved: true
};

// The run's analyses in stage order, a cached stage standing for the analysis it reused.
const runAnalysisIds = (run: PipelineRun): string[] => [...run.stages]
    .sort((left, right) => left.index - right.index)
    .flatMap((stage) => {
        if (stage.kind !== 'plugin') return [];
        const analysisId = stage.cacheHit ? stage.cachedFromAnalysisId : stage.analysisId;
        return analysisId ? [analysisId] : [];
    });

// An analysis that has output at the timestep: it exists, did not fail, and covers the frame.
const hasOutputAt = (
    analysis: Analysis | undefined,
    timestep: number | undefined,
    trajectoryTimesteps: number[]
): boolean => {
    if (!analysis || normalizeCanvasAnalysisStatus(analysis.status) === AnalysisStatus.Failed) return false;
    const covered = getSelectedTimestepsForAnalysis(analysis, trajectoryTimesteps);
    return !covered || timestep === undefined || covered.includes(timestep);
};

// The analysis whose per-atom properties a pipeline's stages read beside the frame's own columns:
// the analysis on screen, else the first of the pipeline's run with output at this frame. Every
// stage editor and the viewer take it from here, so a stage reads the same properties in its
// editor as where it is applied.
const usePipelineAnalysis = ({
    trajectoryId,
    pipelineKey,
    enabled = true
}: UsePipelineAnalysisParams): PipelineAnalysis => {
    const { analysisId: viewedAnalysisId } = useCanvasUrlState();
    const activeKey = useCanvasPipelineStore((state) => (
        trajectoryId ? state.activeKeyByTrajectory[trajectoryId] : undefined
    ));
    const currentTimestep = useEditorStore((state) => state.currentTimestep);
    const trajectoryTimesteps = useEditorStore((state) => state.trajectoryTimesteps);
    const runId = trajectoryId ? pipelineRunIdOf(trajectoryId, pipelineKey ?? activeKey) : undefined;
    // Public canvases list no runs.
    const listsRuns = useCanvasAccessMode() !== 'public';
    const readsRun = enabled && !viewedAnalysisId && Boolean(trajectoryId && runId) && listsRuns;

    const runsQuery = useCanvasPipelineRuns(trajectoryId, { enabled: readsRun });
    const analysesQuery = useCanvasTrajectoryAnalyses(trajectoryId, { enabled: readsRun });
    const runsFailed = Boolean(runsQuery.error);
    const analysesFailed = Boolean(analysesQuery.error);

    return useMemo<PipelineAnalysis>(() => {
        if (viewedAnalysisId) {
            return {
                analysisId: viewedAnalysisId,
                isResolved: true
            };
        }
        if (!readsRun) {
            return RESOLVED_WITHOUT_ANALYSIS;
        }
        if (!runsQuery.isLoaded || !analysesQuery.isLoaded) {
            // A list that failed to load leaves the frame's own columns rather than nothing.
            return {
                analysisId: undefined,
                isResolved: runsFailed || analysesFailed
            };
        }

        const run = runsQuery.runs.find((candidate) => candidate._id === runId);
        if (!run) {
            return RESOLVED_WITHOUT_ANALYSIS;
        }
        const analysesById = new Map(analysesQuery.analyses.map((analysis) => [analysis._id, analysis]));
        return {
            analysisId: runAnalysisIds(run).find((analysisId) => (
                hasOutputAt(analysesById.get(analysisId), currentTimestep, trajectoryTimesteps)
            )),
            isResolved: true
        };
    }, [
        analysesQuery.analyses,
        analysesQuery.isLoaded,
        analysesFailed,
        currentTimestep,
        readsRun,
        runId,
        runsQuery.runs,
        runsQuery.isLoaded,
        runsFailed,
        trajectoryTimesteps,
        viewedAnalysisId
    ]);
};

export default usePipelineAnalysis;
