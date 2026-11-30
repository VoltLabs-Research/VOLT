import { Button, cn } from '@heroui/react';
import { X } from 'lucide-react';
import { useEditorStore } from '@/modules/canvas/store/editor';
import Viewport from '../Viewport';
import { useShallow } from 'zustand/react/shallow';
import { useMemo } from 'react';
import { DEFAULT_SCENE } from '@/modules/fractal/utils/scene-utils';

import type { FractalSceneRef } from '@/modules/fractal/contracts/scene-ref';
import type { FractalSceneConfig } from '@/modules/fractal/contracts/scene-config';
import type { Trajectory } from '@volt/contracts/modules/trajectory/domain';
import type { ReactNode, RefObject } from 'react';

interface ViewportGridProps {
    trajectory: Trajectory | null | undefined;
    currentTimestep: number | undefined;
    sceneConfig: FractalSceneConfig;
    analysisId: string | undefined;
    forcedGlbUrl?: string | null;
    showGrid: boolean;
    showGizmo: boolean;
    sceneRef: RefObject<FractalSceneRef | null>;
    bodyContent?: ReactNode;
    renderScene: boolean;
}

const gridClassName = (count: number): string => {
    if (count <= 1) {
        return 'grid-cols-1 grid-rows-1';
    }

    if (count === 2) {
        return 'grid-cols-2 grid-rows-1 max-md:grid-cols-1 max-md:grid-rows-2';
    }

    return 'grid-cols-2 grid-rows-2';
};

const ViewportGrid = ({
    trajectory,
    currentTimestep,
    sceneConfig,
    analysisId,
    forcedGlbUrl,
    showGrid,
    showGizmo,
    sceneRef,
    bodyContent,
    renderScene
}: ViewportGridProps) => {
    const {
        viewportPanes,
        focusedViewportPaneId,
        focusViewportPane,
        closeViewportPane
    } = useEditorStore(useShallow((state) => ({
        viewportPanes: state.viewportPanes,
        focusedViewportPaneId: state.focusedViewportPaneId,
        focusViewportPane: state.focusViewportPane,
        closeViewportPane: state.closeViewportPane
    })));

    // Each pane is lit for what it shows: the focused one by the store's scene, the others by the
    // scene last brought into them, as the store chooses its own.
    const paneSceneConfigs = useMemo(() => new Map(viewportPanes.map((pane) => [
        pane.id,
        pane.id === focusedViewportPaneId
            ? sceneConfig
            : {
                ...sceneConfig,
                activeScene: pane.scenes[pane.scenes.length - 1] ?? DEFAULT_SCENE
            }
    ])), [focusedViewportPaneId, sceneConfig, viewportPanes]);

    return (
        <div className='relative flex min-h-0 w-full flex-1 flex-col overflow-hidden'>
            {viewportPanes.length <= 1 ? (
                <Viewport
                    trajectory={trajectory}
                    currentTimestep={currentTimestep}
                    sceneConfig={sceneConfig}
                    analysisId={analysisId}
                    forcedGlbUrl={forcedGlbUrl}
                    showGrid={showGrid}
                    showGizmo={showGizmo}
                    sceneRef={sceneRef}
                    bodyContent={bodyContent}
                    renderScene={renderScene}
                />
            ) : (
                <div className={cn('grid min-h-0 w-full flex-1 gap-px bg-foreground/10', gridClassName(viewportPanes.length))}>
                    {viewportPanes.map((pane, index) => {
                        const focused = pane.id === focusedViewportPaneId;
                        return (
                            <div
                                key={pane.id}
                                className={cn(
                                    'relative flex min-h-0 min-w-0 flex-col overflow-hidden bg-white dark:bg-canvas',
                                    focused ? 'ring-1 ring-inset ring-foreground' : 'ring-0'
                                )}
                                onPointerDown={() => focusViewportPane(pane.id)}
                            >
                                <div className='pointer-events-none absolute left-2 top-2 z-[3] flex h-[1.375rem] items-center rounded-full bg-canvas/70 px-2 text-2xs font-medium text-muted'>
                                    Pane {index + 1}
                                </div>
                                <div className='absolute right-1.5 top-1.5 z-[3]'>
                                    <Button
                                        variant='ghost'
                                        size='sm'
                                        isIconOnly
                                        aria-label={`Close pane ${index + 1}`}
                                        onPress={() => closeViewportPane(pane.id)}
                                    >
                                        <X size={12} aria-hidden='true' />
                                    </Button>
                                </div>
                                <Viewport
                                    trajectory={trajectory}
                                    currentTimestep={currentTimestep}
                                    sceneConfig={paneSceneConfigs.get(pane.id) ?? sceneConfig}
                                    analysisId={focused ? analysisId : pane.analysisId ?? analysisId}
                                    forcedGlbUrl={forcedGlbUrl}
                                    showGrid={showGrid}
                                    showGizmo={showGizmo}
                                    sceneRef={focused ? sceneRef : { current: null }}
                                    bodyContent={focused ? bodyContent : undefined}
                                    renderScene={renderScene}
                                    // The pane in focus draws what the panel shows; the others keep their own.
                                    paneScenes={focused ? undefined : pane.scenes}
                                    paneMergeGroups={focused ? undefined : pane.mergeGroups}
                                    paneAnalysisId={focused ? undefined : pane.analysisId}
                                    screenshotEnabled={focused}
                                    playbackEnabled={focused}
                                />
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
};

export default ViewportGrid;
