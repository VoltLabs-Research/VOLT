import { useKeyboardShortcutsStore } from '../../store/use-keyboard-shortcuts-store';
import { useScreenshotStore } from '../../store/use-screenshot-store';
import { useCommandPaletteStore } from '../../store/use-command-palette-store';
import { useEditorStore } from '@/modules/canvas/store/editor';
import { clearShortcutActions, registerShortcutAction } from '../../utils/shortcut-actions';
import { isTypingInField } from '../../utils/keyboard-target';
import useCanvasUrlState from '../../hooks/use-canvas-url-state';

import { useEffect, useRef } from 'react';

const normalizeKey = (key: string): string => {
    const keyMap: Record<string, string> = {
        ' ': 'space',
        '+': '=',
        '_': '-',
        add: '=',
        subtract: '-'
    };
    const lower = key.toLowerCase();
    return keyMap[lower] ?? lower;
};

const DOCS_URL = 'https://docs.voltcloud.dev';
const RELEASE_NOTES_URL = 'https://github.com/voltlabs-research';

const openExternalUrl = (url: string) => window.open(url, '_blank', 'noopener,noreferrer');

interface UseKeyboardShortcutsParams {
    trajectoryId?: string;
    onImport?: () => void;
    onDownloadAnalyses?: () => void;
    onStartGuidedTour?: () => void;
}

const useKeyboardShortcuts = ({
    trajectoryId,
    onImport,
    onDownloadAnalyses,
    onStartGuidedTour
}: UseKeyboardShortcutsParams) => {
    const setShortcutEnabled = useKeyboardShortcutsStore((s) => s.setShortcutEnabled);
    const {
        showWidgets,
        showGrid,
        showGizmo,
        searchParams,
        updateSearchParams,
    } = useCanvasUrlState();

    useEffect(() => {
        setShortcutEnabled('import-trajectory', Boolean(onImport));
        setShortcutEnabled('download-analyses', Boolean(onDownloadAnalyses));
        setShortcutEnabled('guided-tour', Boolean(onStartGuidedTour));
    }, [onImport, onDownloadAnalyses, onStartGuidedTour, setShortcutEnabled]);

    const actionsRef = useRef<Record<string, () => void>>({});

    useEffect(() => {
        // Stepping goes through the store, as the transport buttons and the timeline do.
        actionsRef.current = {
            'play-pause': () => {
                useEditorStore.getState().togglePlay({ trajectoryId });
            },
            'timestep-prev': () => useEditorStore.getState().stepTimestep(-1),
            'timestep-next': () => useEditorStore.getState().stepTimestep(1),
            'timestep-prev-10': () => useEditorStore.getState().stepTimestep(-10),
            'timestep-next-10': () => useEditorStore.getState().stepTimestep(10),
            'timestep-first': () => useEditorStore.getState().seekTimestep('first'),
            'timestep-last': () => useEditorStore.getState().seekTimestep('last'),

            'speed-up': () => {
                const { playSpeed, setPlaySpeed } = useEditorStore.getState();
                setPlaySpeed(Math.min(10, playSpeed + 0.5));
            },

            'speed-down': () => {
                const { playSpeed, setPlaySpeed } = useEditorStore.getState();
                setPlaySpeed(Math.max(0.1, playSpeed - 0.5));
            },

            'toggle-grid': () => {
                updateSearchParams({ grid: showGrid ? null : 'true' }, { replace: true });
            },

            'toggle-widgets': () => {
                updateSearchParams({ widgets: showWidgets ? 'false' : null }, { replace: true });
            },

            'toggle-gizmo': () => {
                updateSearchParams({ gizmo: showGizmo ? 'false' : null }, { replace: true });
            },

            'reset-camera': () => {
                window.dispatchEvent(new CustomEvent('Volt:camera-command', {
                    detail: { command: 'reset-camera' }
                }));
            },

            'increase-point-size': () => {
                useEditorStore.getState().increasePointSize();
            },

            'decrease-point-size': () => {
                useEditorStore.getState().decreasePointSize();
            },

            'command-palette': () => {
                useCommandPaletteStore.getState().toggle();
            },

            'undo': () => {
                useEditorStore.temporal.getState().undo();
            },

            'redo': () => {
                useEditorStore.temporal.getState().redo();
            },

            'screenshot': () => {
                useScreenshotStore.getState().requestCapture();
            },

            'escape': () => {
                if (useCommandPaletteStore.getState().isOpen) {
                    useCommandPaletteStore.getState().close();
                }
            },

            'import-trajectory': () => {
                onImport?.();
            },

            'download-analyses': () => {
                onDownloadAnalyses?.();
            },

            'toggle-fullscreen': () => {
                if (document.fullscreenElement) {
                    void document.exitFullscreen();
                    return;
                }

                void document.documentElement.requestFullscreen();
            },

            'toggle-status-bar': () => {
                const isVisible = searchParams.get('statusBar') !== 'false';
                updateSearchParams({ statusBar: isVisible ? 'false' : 'true' });
            },

            'guided-tour': () => {
                onStartGuidedTour?.();
            },

            'open-docs': () => {
                openExternalUrl(DOCS_URL);
            },

            'open-release-notes': () => {
                openExternalUrl(RELEASE_NOTES_URL);
            }
        };

        for (const [id, action] of Object.entries(actionsRef.current)) {
            registerShortcutAction(id, action);
        }

        return () => {
            clearShortcutActions();
        };
    }, [
        showWidgets,
        showGrid,
        showGizmo,
        trajectoryId,
        searchParams,
        updateSearchParams,
        onImport,
        onDownloadAnalyses,
        onStartGuidedTour
    ]);

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            // Escape only closes the command palette; otherwise it belongs to whatever is open
            // (a menu, a popover, a search field), which never sees it if it is taken here.
            if (e.key === 'Escape' && !useCommandPaletteStore.getState().isOpen) return;

            if (isTypingInField(e) && e.key !== 'Escape') return;

            const normalizedKey = normalizeKey(e.key);
            const isLetter = /^[a-z]$/.test(normalizedKey);
            const isSpecialKey = e.key.length > 1;

            const pressedKeys: string[] = [];
            if (e.ctrlKey) pressedKeys.push('ctrl');
            if (e.shiftKey && (isLetter || isSpecialKey)) pressedKeys.push('shift');
            if (e.altKey) pressedKeys.push('alt');
            if (e.metaKey) pressedKeys.push('meta');
            pressedKeys.push(normalizedKey);

            const currentShortcuts = useKeyboardShortcutsStore.getState().shortcuts;
            const scope = useKeyboardShortcutsStore.getState().currentScope;

            for (const [id, shortcut] of currentShortcuts) {
                if (shortcut.enabled === false) continue;

                if (shortcut.scope === 'canvas' && scope !== 'canvas') {
                    continue;
                }

                const matches =
                    shortcut.keys.length === pressedKeys.length &&
                    shortcut.keys.every((k) => pressedKeys.includes(k));

                if (matches) {
                    e.preventDefault();
                    e.stopPropagation();

                    const action = actionsRef.current[id];
                    if (action) {
                        action();
                    }

                    return;
                }
            }
        };

        window.addEventListener('keydown', handleKeyDown, { capture: true });
        return () => window.removeEventListener('keydown', handleKeyDown, { capture: true });
    }, []);
};

export default useKeyboardShortcuts;
