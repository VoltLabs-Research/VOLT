import { analysisCopy } from '@/modules/analysis/i18n/errors';
import { removeAnalysisCaches } from '@/modules/analysis/services/cache';
import {
    invalidateSceneArtifacts,
    removeSceneArtifactsForAnalysisFromCache
} from '@/modules/trajectory/hooks/scene-artifacts/queries';
import { showPromise } from '@/shared/ui/hooks/toast';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { analysisRoutes } from '@volt/contracts/modules/analysis/routes';
import { useCallback, useRef } from 'react';
import { useEditorStore } from '@/modules/canvas/store/editor';
import useLatestCallback from '../../hooks/use-latest-callback';

import type { RefObject } from 'react';
import type { SidebarSceneSectionState } from '../../hooks/use-sidebar-scene-section-state';

interface UseSidebarSceneAnalysisDeletionInput {
    selectedAnalysisIdRef: RefObject<string | undefined>;
    setAnalysisId: (analysisId?: string, options?: { replace?: boolean }) => void;
    sectionState: SidebarSceneSectionState;
}

const useSidebarSceneAnalysisDeletion = ({
    selectedAnalysisIdRef,
    setAnalysisId,
    sectionState
}: UseSidebarSceneAnalysisDeletionInput) => {
    const { forgetAnalysis, snapshot, restore } = sectionState;
    // Read when an analysis goes, so the socket handlers built on this stay the same across renders.
    const snapshotRef = useRef(snapshot);
    snapshotRef.current = snapshot;

    // The analysis leaves the lists, its artifacts the scene lists, and its scenes the viewport;
    // what answers is how to put all of it back.
    const applyDeletedAnalysisLocally = useCallback((analysisId: string) => {
        const editorState = useEditorStore.getState();
        const editorSnapshot = {
            activeScene: editorState.activeScene,
            activeScenes: editorState.activeScenes,
            viewportPanes: editorState.viewportPanes
        };
        const sectionSnapshot = snapshotRef.current();
        const selectedAnalysisId = selectedAnalysisIdRef.current;
        const restoreAnalyses = removeAnalysisCaches(analysisId);
        const restoreArtifacts = removeSceneArtifactsForAnalysisFromCache(analysisId);

        editorState.removeAnalysisScenes(analysisId);
        forgetAnalysis(analysisId);
        if (selectedAnalysisId === analysisId) {
            setAnalysisId(undefined, { replace: true });
        }

        return () => {
            restoreAnalyses();
            restoreArtifacts();
            restore(sectionSnapshot);
            useEditorStore.setState(editorSnapshot);
            if (selectedAnalysisId === analysisId) {
                setAnalysisId(selectedAnalysisId, { replace: true });
            }
        };
    }, [forgetAnalysis, restore, selectedAnalysisIdRef, setAnalysisId]);

    // The DELETE refreshes the team's analyses above it; the scene artifacts live under the trajectory.
    const removeAnalysis = useMutation(analysisRoutes.remove, {
        optimistic: (_, { path }) => applyDeletedAnalysisLocally(String(path.analysisId)),
        onSuccess: () => {
            void invalidateSceneArtifacts();
        }
    });

    // Keeps its identity, so the rows that take deleteAnalysis are left alone between renders.
    const runRemoveAnalysis = useLatestCallback(removeAnalysis.run);
    const deleteAnalysis = useCallback(async (analysisId: string) => {
        await showPromise(
            runRemoveAnalysis({ path: { analysisId } }),
            {
                loading: { title: 'Deleting analysis...' },
                success: { title: 'Analysis deleted successfully' },
                error: { title: 'Failed to delete analysis' },
                copy: analysisCopy
            }
        );
    }, [runRemoveAnalysis]);

    return {
        applyDeletedAnalysisLocally,
        deleteAnalysis
    };
};

export default useSidebarSceneAnalysisDeletion;
