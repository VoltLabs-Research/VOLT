import { analysisQuery } from '@/modules/analysis/hooks/queries';
import { removeAnalysisCaches, snapshotAnalysisCaches, cancelAnalysisCacheQueries } from '@/modules/analysis/services/cache';
import {
    cancelSceneArtifactCacheQueries,
    invalidateSceneArtifacts,
    removeSceneArtifactsForAnalysisFromCache,
    snapshotSceneArtifactCaches
} from '@/modules/trajectory/hooks/scene-artifacts/queries';
import { restoreQueryDataSnapshot } from '@/shared/query/cache-utils';
import { showPromise } from '@/shared/ui/hooks/toast';
import { useCallback } from 'react';
import { useEditorStore } from '@/modules/canvas/store/editor';

import type { RefObject } from 'react';
import type { QueryDataSnapshot } from '@/shared/query/cache-utils';
import type { SceneObjectType } from '@/modules/fractal/contracts/scene';
import type { ViewportPane } from '@/modules/fractal/contracts/editor/scene-types';
import type { SidebarSceneSectionSnapshot, SidebarSceneSectionState } from '../../hooks/use-sidebar-scene-section-state';

interface UseSidebarSceneAnalysisDeletionInput {
    selectedAnalysisIdRef: RefObject<string | undefined>;
    setAnalysisId: (analysisId?: string, options?: { replace?: boolean }) => void;
    sectionState: SidebarSceneSectionState;
}

interface DeleteAnalysisOptimisticContext {
    analysisSnapshot: QueryDataSnapshot;
    sceneArtifactSnapshot: QueryDataSnapshot;
    sectionSnapshot: SidebarSceneSectionSnapshot;
    selectedAnalysisIdSnapshot?: string;
    clearedSelectedAnalysis: boolean;
    editorSnapshot: {
        activeScene: SceneObjectType;
        activeScenes: SceneObjectType[];
        viewportPanes: ViewportPane[];
    };
}

const useSidebarSceneAnalysisDeletion = ({
    selectedAnalysisIdRef,
    setAnalysisId,
    sectionState
}: UseSidebarSceneAnalysisDeletionInput) => {
    const { forgetAnalysis, snapshot, restore } = sectionState;

    const applyDeletedAnalysisLocally = useCallback((analysisId: string) => {
        removeAnalysisCaches(analysisId);
        removeSceneArtifactsForAnalysisFromCache(analysisId);
        useEditorStore.getState().removeAnalysisScenes(analysisId);
        forgetAnalysis(analysisId);

        if (selectedAnalysisIdRef.current === analysisId) {
            setAnalysisId(undefined, { replace: true });
        }
    }, [forgetAnalysis, selectedAnalysisIdRef, setAnalysisId]);

    const deleteAnalysisMutation = analysisQuery.useDeleteMutation({
        onMutate: async (analysisId): Promise<DeleteAnalysisOptimisticContext> => {
            await Promise.all([
                cancelAnalysisCacheQueries(),
                cancelSceneArtifactCacheQueries()
            ]);

            const editorState = useEditorStore.getState();
            const context: DeleteAnalysisOptimisticContext = {
                analysisSnapshot: snapshotAnalysisCaches(),
                sceneArtifactSnapshot: snapshotSceneArtifactCaches(),
                sectionSnapshot: snapshot(),
                selectedAnalysisIdSnapshot: selectedAnalysisIdRef.current,
                clearedSelectedAnalysis: selectedAnalysisIdRef.current === analysisId,
                editorSnapshot: {
                    activeScene: editorState.activeScene,
                    activeScenes: editorState.activeScenes,
                    viewportPanes: editorState.viewportPanes
                }
            };

            applyDeletedAnalysisLocally(analysisId);

            return context;
        },
        onError: (_error, _analysisId, context) => {
            const rollback = context as DeleteAnalysisOptimisticContext | undefined;
            if (!rollback) return;

            restoreQueryDataSnapshot(rollback.analysisSnapshot);
            restoreQueryDataSnapshot(rollback.sceneArtifactSnapshot);
            restore(rollback.sectionSnapshot);
            useEditorStore.setState(rollback.editorSnapshot);
            if (rollback.clearedSelectedAnalysis) {
                setAnalysisId(rollback.selectedAnalysisIdSnapshot, { replace: true });
            }
        },
        onSettled: () => {
            void analysisQuery.cache.invalidate();
            void invalidateSceneArtifacts();
        }
    });

    const deleteAnalysis = async (analysisId: string) => {
        await showPromise(
            deleteAnalysisMutation.mutateAsync(analysisId),
            {
                loading: { title: 'Deleting analysis...' },
                success: { title: 'Analysis deleted successfully' },
                error: { title: 'Failed to delete analysis' }
            }
        );
    };

    return {
        applyDeletedAnalysisLocally,
        deleteAnalysis
    };
};

export default useSidebarSceneAnalysisDeletion;
