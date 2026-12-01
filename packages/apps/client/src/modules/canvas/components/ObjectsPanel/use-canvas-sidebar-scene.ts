import { isSameScene, isSameSceneRenderMetadata } from '../../utils/scene-identity';
import useExposureManager from '../../hooks/use-exposure-manager';
import useCanvasAnalysisStatus from '../../hooks/use-canvas-analysis-status';
import useSidebarSceneAnalysisDeletion from './use-sidebar-scene-analysis-deletion';
import useSidebarSceneExecutionNotifications from './use-sidebar-scene-execution-notifications';
import useSidebarSceneSectionState from '../../hooks/use-sidebar-scene-section-state';
import useSidebarSceneSocketSync from '../../hooks/use-sidebar-scene-socket-sync';
import {
    buildAnalysisSections,
    filterSectionsByTimestep,
    filterVisibleSections
} from '../../utils/sidebar-scene-sections';
import {
    extractTrajectoryTimesteps,
    getSelectedTimestepsForAnalysis,
    resolveTimestepForAnalysis
} from '../../utils/selected-timestep-analysis';
import { useEditorStore } from '@/modules/canvas/store/editor';
import { useScreenshotStore } from '@/modules/canvas/store/use-screenshot-store';
import useCanvasUrlState from '../../hooks/use-canvas-url-state';
import { buildPluginScene, resolveExposureSceneRenderMetadata } from '../../utils/plugin-exposure-export';

import useCanvasTrajectoryAnalyses from '../../hooks/use-canvas-trajectory-analyses';
import { resolveAnalysisPluginId } from '@/modules/analysis/utils/resolve-plugin-id';
import usePluginSelectors from '@/modules/plugin/hooks/plugin/use-plugin-selectors';
import { sileo } from 'sileo';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { usePendingPluginExecutionsStore } from '../../store/use-pending-plugin-executions-store';
import { DEFAULT_SCENE } from '@/modules/fractal/utils/scene-utils';

import type { Analysis } from '@volt/contracts/modules/analysis/domain';
import type { RenderableExposure } from '@/modules/plugin/hooks/plugin/use-plugin-selectors';
import type { SceneObjectType } from '@/modules/fractal/contracts/scene';
import type { Trajectory } from '@volt/contracts/modules/trajectory/domain';

interface UseCanvasSidebarSceneProps {
    trajectory?: Trajectory | null;
    trajectoryId?: string;
}

const scrollRightPanelToTop = (): (() => void) => {
    const raf = window.requestAnimationFrame(() => {
        const panel = document.getElementById('canvas-right-panel');
        const targets = [
            panel,
            panel?.querySelector<HTMLElement>('.canvas-objects-panel__top'),
            panel?.querySelector<HTMLElement>('.canvas-tree-container')
        ].filter((target): target is HTMLElement => Boolean(target));

        targets.forEach((target) => {
            target.scrollTo({
                top: 0,
                behavior: 'smooth'
            });
        });
    });

    return () => window.cancelAnimationFrame(raf);
};

const useCanvasSidebarScene = ({ trajectory, trajectoryId: propTrajectoryId }: UseCanvasSidebarSceneProps) => {
    const trajectoryId = propTrajectoryId || trajectory?._id;

    const {
        setActiveScene,
        activeScene,
        addScene,
        removeScene,
        activeScenes,
        currentTimestep,
        setCurrentTimestep
    } = useEditorStore(useShallow((s) => ({
        setActiveScene: s.setActiveScene,
        activeScene: s.activeScene,
        addScene: s.addScene,
        removeScene: s.removeScene,
        activeScenes: s.activeScenes,
        currentTimestep: s.currentTimestep,
        setCurrentTimestep: s.setCurrentTimestep
    })));

    const { analysisId: analysisConfigId, setAnalysisId } = useCanvasUrlState();

    const { exposureEntries, getEntry, loadExposuresForAnalysis, resetEntries } = useExposureManager({ trajectoryId });
    const { getAnalysisStatus } = useCanvasAnalysisStatus({ trajectoryId, enabled: !!trajectoryId });
    const { pluginsById } = usePluginSelectors();
    const [searchQuery, setSearchQuery] = useState('');

    const sectionState = useSidebarSceneSectionState();
    const {
        expandedSections,
        expandSection,
        toggleSection,
        reset: resetSectionState
    } = sectionState;

    const selectedAnalysisIdRef = useRef<string | undefined>(analysisConfigId);
    useEffect(() => { selectedAnalysisIdRef.current = analysisConfigId; }, [analysisConfigId]);

    const activeSceneRef = useRef(activeScene);
    useEffect(() => { activeSceneRef.current = activeScene; }, [activeScene]);

    const manualSelectionRef = useRef<string | null>(null);

    // An analysis picked in the pipeline list becomes current without touching what the scene shows.
    const sceneKeptForAnalysisIdRef = useRef<string | null>(null);
    useEffect(() => {
        if (sceneKeptForAnalysisIdRef.current !== analysisConfigId) sceneKeptForAnalysisIdRef.current = null;
    }, [analysisConfigId]);

    // The analysis in the URL is one of the trajectory's: the canvas lists them all.
    const { analyses: resolvedAnalyses, isLoading: bootstrapLoading } = useCanvasTrajectoryAnalyses(trajectoryId);

    const selectedAnalysis = useMemo(() => {
        if (!analysisConfigId) {
            return undefined;
        }

        return resolvedAnalyses.find((analysis) => analysis._id === analysisConfigId);
    }, [resolvedAnalyses, analysisConfigId]);

    useEffect(() => {
        resetSectionState();
        setSearchQuery('');
        resetEntries();
    }, [trajectoryId, resetSectionState, resetEntries]);

    useEffect(() => {
        if (!trajectoryId) {
            return;
        }
        return () => {
            const { entries } = usePendingPluginExecutionsStore.getState();
            Object.values(entries).forEach((entry) => {
                if (entry.trajectoryId !== trajectoryId) {
                    return;
                }
                if (entry.toastId) {
                    sileo.dismiss(entry.toastId);
                }
                usePendingPluginExecutionsStore.getState().remove(entry.analysisId);
            });
        };
    }, [trajectoryId]);

    const { applyDeletedAnalysisLocally, deleteAnalysis } = useSidebarSceneAnalysisDeletion({
        selectedAnalysisIdRef,
        setAnalysisId,
        sectionState
    });

    const { announceAnalysisStatus, clearAutoSelectChain } = useSidebarSceneExecutionNotifications({
        analyses: resolvedAnalyses,
        selectedAnalysisIdRef,
        setAnalysisId,
        setCurrentTimestep
    });

    useSidebarSceneSocketSync({
        trajectoryId,
        analyses: resolvedAnalyses,
        applyDeletedAnalysisLocally,
        announceAnalysisStatus
    });

    useEffect(() => {
        if (!analysisConfigId) return;
        expandSection(analysisConfigId);
        loadExposuresForAnalysis(analysisConfigId);
        return scrollRightPanelToTop();
    }, [analysisConfigId, expandSection, loadExposuresForAnalysis]);

    useEffect(() => {
        if (resolvedAnalyses.length === 0) return;
        expandedSections.forEach((analysisId) => {
            if (!resolvedAnalyses.some((analysis) => analysis._id === analysisId)) return;
            const entry = getEntry(analysisId);
            if (entry.state === 'idle' || entry.state === 'error') {
                loadExposuresForAnalysis(analysisId);
            }
        });
    }, [expandedSections, resolvedAnalyses, getEntry, loadExposuresForAnalysis]);

    // The selected analysis's exposures can arrive after it is selected (by URL, by the assistant),
    // so the scene is chosen again when they do.
    const selectedEntryState = analysisConfigId ? exposureEntries.get(analysisConfigId)?.state : undefined;

    useEffect(() => {
        if (!analysisConfigId) return;
        if (sceneKeptForAnalysisIdRef.current === analysisConfigId) return;
        if (useScreenshotStore.getState().isFigureBatchActive) return;
        if (useEditorStore.getState().activeScenes.length === 0) return;

        const entry = getEntry(analysisConfigId);
        if (entry.state !== 'loaded') return;

        if (manualSelectionRef.current === analysisConfigId) {
            manualSelectionRef.current = null;
            return;
        }

        const plugin = selectedAnalysis ? pluginsById[resolveAnalysisPluginId(selectedAnalysis)] : undefined;
        const buildSceneForExposure = (exposure: RenderableExposure) => buildPluginScene({
            analysisId: exposure.analysisId,
            exposureId: exposure.exposureId,
            sceneRenderMetadata: resolveExposureSceneRenderMetadata({
                exposureId: exposure.exposureId,
                exposureExport: exposure.export,
                plugin
            })
        });

        const currentScene = activeSceneRef.current;
        const { exposures } = entry;

        if (currentScene.source === 'plugin') {
            const match = exposures.find((exposure) => exposure.exposureId === currentScene.sceneType);
            if (match) {
                const nextScene = buildSceneForExposure(match);

                if (currentScene.analysisId === nextScene.analysisId
                    && currentScene.exposureId === nextScene.exposureId
                    && isSameSceneRenderMetadata(currentScene.sceneRenderMetadata, nextScene.sceneRenderMetadata)) {
                    return;
                }

                setActiveScene(nextScene);
                return;
            }
        }

        if (exposures.length > 0) {
            const primaryExposureId = selectedAnalysis?.expectedArtifacts?.find((artifact) => artifact.isPrimary)?.exposureId;
            setActiveScene(buildSceneForExposure(
                exposures.find((exposure) => exposure.exposureId === primaryExposureId) ?? exposures[0]
            ));
            return;
        }

        setActiveScene(DEFAULT_SCENE);
    }, [analysisConfigId, selectedEntryState, getEntry, pluginsById, selectedAnalysis, setActiveScene]);

    const trajectoryTimesteps = useMemo(() => extractTrajectoryTimesteps(trajectory), [trajectory]);

    const filteredSections = useMemo(() => {
        return filterVisibleSections(
            buildAnalysisSections(resolvedAnalyses, exposureEntries, analysisConfigId),
            analysisConfigId,
            searchQuery,
            getAnalysisStatus
        );
    }, [resolvedAnalyses, exposureEntries, analysisConfigId, searchQuery, getAnalysisStatus]);

    // Keyed by which sections are listed, so playback, which moves the timestep every frame, keeps the
    // same list until a section actually comes or goes.
    const listedSectionIds = useMemo(() => {
        return filterSectionsByTimestep(filteredSections, analysisConfigId, currentTimestep, trajectoryTimesteps)
            .map((section) => section.analysis._id)
            .join(' ');
    }, [filteredSections, analysisConfigId, currentTimestep, trajectoryTimesteps]);

    const sceneCollectionSections = useMemo(() => {
        const listed = new Set(listedSectionIds.split(' '));
        return filteredSections.filter((section) => listed.has(section.analysis._id));
    }, [filteredSections, listedSectionIds]);

    const isSceneInActiveScenes = useCallback((scene: SceneObjectType) => {
        return activeScenes.some((candidate) => isSameScene(candidate, scene));
    }, [activeScenes]);

    // The canvas page holds the timestep to the frames of the analysis on screen; see the coordinator.

    const onSelectScene = useCallback((scene: SceneObjectType, analysis?: Analysis) => {
        clearAutoSelectChain();
        if (scene.source === 'plugin') {
            manualSelectionRef.current = scene.analysisId;
        }

        // Moved to a frame the analysis covers before it shows, so its model is never asked for
        // at a frame it lacks; the coordinator holds the same rule from then on.
        if (analysis?._id) {
            // Read here rather than captured, so the handler stays the same across playback frames.
            const { currentTimestep } = useEditorStore.getState();
            const nextTimestep = resolveTimestepForAnalysis(
                getSelectedTimestepsForAnalysis(analysis, trajectoryTimesteps),
                currentTimestep
            );
            if (nextTimestep !== undefined && nextTimestep !== currentTimestep) {
                setCurrentTimestep(nextTimestep);
            }
        }

        setActiveScene(scene);
        setAnalysisId(analysis?._id, { replace: true });
    }, [clearAutoSelectChain, setActiveScene, setAnalysisId, setCurrentTimestep, trajectoryTimesteps]);

    // The coordinator moves the timestep to one the analysis has data for once it is current.
    const onSelectAnalysis = useCallback((analysis: Analysis) => {
        clearAutoSelectChain();
        sceneKeptForAnalysisIdRef.current = analysis._id;
        setAnalysisId(analysis._id, { replace: true });
    }, [clearAutoSelectChain, setAnalysisId]);

    return {
        searchQuery,
        expandedSections,
        analyses: resolvedAnalyses,

        filteredSections,
        sceneCollectionSections,
        showSectionsSkeleton: bootstrapLoading,

        activeScene,
        addScene,
        removeScene,
        onSelectScene,
        onSelectAnalysis,
        isSceneInActiveScenes,

        toggleSection,
        expandSection,
        onDeleteAnalysis: deleteAnalysis,
        applyDeletedAnalysisLocally,
        onRetryLoadExposures: loadExposuresForAnalysis
    };
};

export default useCanvasSidebarScene;
