import { useCallback, useEffect, useMemo, useRef } from 'react';
import { sileo } from 'sileo';
import { ErrorSurface } from '@/shared/contracts/errors';
import { reportError } from '@/shared/errors/core/report-error';
import { invalidateSceneArtifacts } from '@/modules/trajectory/hooks/scene-artifacts/queries';
import { pluginCopy } from '@/modules/plugin/i18n/errors';
import { showPromise } from '@/shared/ui/hooks/toast';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { analysisRoutes } from '@volt/contracts/modules/analysis/routes';
import { pluginRoutes } from '@volt/contracts/modules/plugin/routes';
import { useCanvasPipelineStore } from '@/modules/canvas/store/canvas-pipeline';
import { buildPipelineRunSections } from '../../utils/pipeline-run-sections';
import useCanvasPipelineRuns from '../../hooks/use-canvas-pipeline-runs';
import useLatestCallback from '../../hooks/use-latest-callback';
import { toDraftStages } from '../../utils/pipeline-run-restore';

import type { AnalysisSectionData } from '../../utils/sidebar-scene-sections';
import type { PipelineRun } from '@volt/contracts/modules/plugin/pipeline-run';

interface UsePipelineRunsProps {
    trajectoryId?: string;
    canMutateCanvas?: boolean;
    sections: AnalysisSectionData[];
    expandedSections: Set<string>;
    expandSection: (id: string) => void;
    applyDeletedAnalysisLocally?: (analysisId: string) => void;
}

const collectOwnedAnalysisIds = (run: PipelineRun): string[] => run.stages
    .map((stage) => stage.analysisId)
    .filter((analysisId): analysisId is string => Boolean(analysisId));

const usePipelineRuns = ({
    trajectoryId,
    canMutateCanvas,
    sections,
    expandedSections,
    expandSection,
    applyDeletedAnalysisLocally
}: UsePipelineRunsProps) => {
    const replaceStages = useCanvasPipelineStore((state) => state.replaceStages);
    const renameMutation = useMutation(pluginRoutes.updatePipelineRun);
    // A run takes the analyses it computed with it; those are listed apart from the runs.
    const deleteMutation = useMutation(pluginRoutes.deletePipelineRun, {
        invalidates: [analysisRoutes.listByTeamId]
    });
    // The handlers take runs that keep their identity, so the panel's rows are left alone between renders.
    const renamePipelineRun = useLatestCallback(renameMutation.run);
    const deletePipelineRun = useLatestCallback(deleteMutation.run);

    const { runs: pipelineRuns } = useCanvasPipelineRuns(trajectoryId);

    const runSections = useMemo(
        () => buildPipelineRunSections({
            sections,
            runs: pipelineRuns
        }),
        [sections, pipelineRuns]
    );

    const autoExpandedTrajectoryRef = useRef<string | undefined>(undefined);
    const newestRunId = runSections[0]?.runId;

    useEffect(() => {
        if (!trajectoryId || newestRunId === undefined) return;
        if (autoExpandedTrajectoryRef.current === trajectoryId) return;

        autoExpandedTrajectoryRef.current = trajectoryId;
        if (!expandedSections.has(newestRunId)) {
            expandSection(newestRunId);
        }
    }, [trajectoryId, newestRunId, expandedSections, expandSection]);

    const restoreRun = useCallback((run: PipelineRun) => {
        if (!trajectoryId) return;

        const stages = toDraftStages(run);
        if (stages.length === 0) {
            sileo.warning({
                title: 'Nothing to restore',
                description: 'This run has no stages that can be rebuilt.'
            });
            return;
        }

        replaceStages(stages, trajectoryId);
        sileo.success({
            title: 'Pipeline restored',
            description: `${stages.length} stage${stages.length === 1 ? '' : 's'} loaded into the pipeline. Run it to recompute.`
        });
    }, [replaceStages, trajectoryId]);

    const renameRun = useCallback(async (run: PipelineRun, name: string) => {
        if (!trajectoryId) return;

        try {
            await renamePipelineRun({
                path: { trajectoryId, pipelineRunId: run._id },
                body: { name }
            });
        } catch (error: unknown) {
            reportError(error, {
                surface: ErrorSurface.Toast,
                fallbackTitle: 'Failed to rename run',
                copy: pluginCopy
            });
        }
    }, [renamePipelineRun, trajectoryId]);

    const deleteRun = useCallback(async (run: PipelineRun) => {
        if (!trajectoryId) return;

        const ownedAnalysisIds = collectOwnedAnalysisIds(run);

        await showPromise(
            deletePipelineRun({
                path: { trajectoryId, pipelineRunId: run._id }
            }).then(async () => {
                ownedAnalysisIds.forEach((analysisId) => {
                    applyDeletedAnalysisLocally?.(analysisId);
                });

                await invalidateSceneArtifacts();
            }),
            {
                loading: { title: 'Deleting run...' },
                success: {
                    title: 'Run deleted',
                    description: ownedAnalysisIds.length > 0
                        ? `${ownedAnalysisIds.length} analysis${ownedAnalysisIds.length === 1 ? '' : 'es'} removed with it.`
                        : undefined
                },
                error: { title: 'Failed to delete run' },
                copy: pluginCopy
            }
        );
    }, [applyDeletedAnalysisLocally, deletePipelineRun, trajectoryId]);

    return {
        runSections,
        onRestoreRun: canMutateCanvas ? restoreRun : undefined,
        onRenameRun: canMutateCanvas ? renameRun : undefined,
        onDeleteRun: canMutateCanvas ? deleteRun : undefined
    };
};

export default usePipelineRuns;
