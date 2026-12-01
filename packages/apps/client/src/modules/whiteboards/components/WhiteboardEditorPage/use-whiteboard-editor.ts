import { whiteboardRoutes } from '@volt/contracts/modules/whiteboards/routes';
import { uploadClusterObjectParts } from '@/shared/api/cluster-object-upload';
import { call } from '@pollium/readable-react/http/call';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { fetchQuery } from '@pollium/readable-react/query/useQuery';
import {
    extractWhiteboardFileIds,
    filterPersistableAppState,
    mergeWhiteboardAppState,
    mergeWhiteboardElements
} from '@/modules/whiteboards/utils/whiteboards';
import { createWhiteboardImageAsset } from '@/modules/whiteboards/utils/excalidraw-images';
import type { PreparedWhiteboardImageAsset } from '@/modules/whiteboards/utils/excalidraw-images';
import { useCallback, useEffect, useRef, useState } from 'react';
import { sileo } from 'sileo';
import type { Whiteboard } from '@volt/contracts/modules/whiteboards/domain';
import type {
    WhiteboardAppState,
    WhiteboardElements,
    WhiteboardFiles,
    WhiteboardStoredScene
} from '@/modules/whiteboards/contracts/excalidraw';

interface UseWhiteboardEditorProps {
    whiteboardId: string;
};

const TITLE_SAVE_DEBOUNCE_MS = 1_000;

// The scene is the board's own JSON, sent as it was saved, with no answer envelope.
const loadScene = async (whiteboardId: string): Promise<WhiteboardStoredScene> => {
    const text = await call(whiteboardRoutes.getState, { path: { whiteboardId }, as: 'text', timeoutMs: 0 });
    return JSON.parse(text) as WhiteboardStoredScene;
};

const loadAsset = (whiteboardId: string, assetId: string): Promise<Blob> => {
    return call(whiteboardRoutes.getAsset, { path: { whiteboardId, assetId }, as: 'blob', timeoutMs: 0 });
};

// The api hands a presigned url, and the file goes to the storage cluster straight from the browser.
const uploadAsset = async (whiteboardId: string, file: File): Promise<string> => {
    const { assetId, uploadUrl } = await call(whiteboardRoutes.uploadAsset, {
        path: { whiteboardId },
        body: {
            fileName: file.name,
            size: file.size,
            ...(file.type ? { type: file.type } : {})
        }
    });

    await uploadClusterObjectParts({
        file,
        parts: [{
            url: uploadUrl,
            offset: 0,
            size: file.size
        }],
        concurrency: 1
    });

    return assetId;
};

const useWhiteboardEditor = ({ whiteboardId }: UseWhiteboardEditorProps) => {
    const [whiteboard, setWhiteboard] = useState<Whiteboard | null>(null);
    const [initialState, setInitialState] = useState<WhiteboardStoredScene | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    // Why the board could not be opened; the page shows it instead of an empty, editable canvas.
    const [loadError, setLoadError] = useState<unknown>(null);
    const [loadAttempt, setLoadAttempt] = useState(0);
    const reload = useCallback(() => setLoadAttempt((attempt) => attempt + 1), []);

    const { run: updateWhiteboard } = useMutation(whiteboardRoutes.update);

    const titleRef = useRef<string | null>(null);
    const titleSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const activeWhiteboardIdRef = useRef(whiteboardId);
    const currentElementsRef = useRef<WhiteboardElements>([]);
    const currentAppStateRef = useRef<WhiteboardAppState>({});
    const currentFilesRef = useRef<WhiteboardFiles>({});
    const ownedFileIdsRef = useRef(new Set<string>());
    const loadingFilesRef = useRef(new Map<string, Promise<PreparedWhiteboardImageAsset>>());

    const updateSceneState = useCallback((nextState: WhiteboardStoredScene) => {
        const resolvedState = {
            elements: nextState.elements,
            appState: nextState.appState,
            files: nextState.files ?? currentFilesRef.current
        } satisfies WhiteboardStoredScene;

        currentElementsRef.current = resolvedState.elements;
        currentAppStateRef.current = resolvedState.appState;
        currentFilesRef.current = resolvedState.files;
        setInitialState(resolvedState);
    }, []);

    const resetEditorState = useCallback(() => {
        if (titleSaveTimerRef.current) {
            clearTimeout(titleSaveTimerRef.current);
            titleSaveTimerRef.current = null;
        }

        titleRef.current = null;
        currentElementsRef.current = [];
        currentAppStateRef.current = {};
        currentFilesRef.current = {};
        ownedFileIdsRef.current.clear();
        loadingFilesRef.current.clear();
        setWhiteboard(null);
        setInitialState(null);
    }, []);

    const hydrateFiles = useCallback(async (elements: WhiteboardElements) => {
        const requestedFileIds = extractWhiteboardFileIds(elements);
        if (requestedFileIds.length === 0) {
            return currentFilesRef.current;
        }

        const loadedFiles = { ...currentFilesRef.current };

        await Promise.allSettled(
            requestedFileIds.map(async (assetId) => {
                if (loadedFiles[assetId]) {
                    return;
                }

                let filePromise = loadingFilesRef.current.get(assetId);
                if (!filePromise) {
                    filePromise = loadAsset(whiteboardId, assetId).then((blob) => createWhiteboardImageAsset(assetId, blob));

                    loadingFilesRef.current.set(assetId, filePromise);
                }

                try {
                    loadedFiles[assetId] = await filePromise;
                    ownedFileIdsRef.current.add(assetId);
                } finally {
                    loadingFilesRef.current.delete(assetId);
                }
            })
        );

        if (activeWhiteboardIdRef.current !== whiteboardId) {
            return currentFilesRef.current;
        }

        currentFilesRef.current = loadedFiles;
        return loadedFiles;
    }, [whiteboardId]);

    useEffect(() => {
        activeWhiteboardIdRef.current = whiteboardId;
        resetEditorState();
    }, [resetEditorState, whiteboardId]);

    useEffect(() => {
        let cancelled = false;

        const load = async () => {
            setIsLoading(true);
            setLoadError(null);
            try {
                const [meta, scene] = await Promise.all([
                    fetchQuery(whiteboardRoutes.get, { path: { whiteboardId } }),
                    loadScene(whiteboardId)
                ]);

                if (cancelled) {
                    return;
                }

                const files = await hydrateFiles(scene.elements);

                if (cancelled) {
                    return;
                }

                setWhiteboard(meta);
                titleRef.current = meta.title ?? null;

                updateSceneState({
                    elements: mergeWhiteboardElements(scene.elements, currentElementsRef.current),
                    appState: mergeWhiteboardAppState(
                        filterPersistableAppState(scene.appState),
                        currentAppStateRef.current
                    ),
                    files: {
                        ...files,
                        ...currentFilesRef.current
                    }
                });
            } catch (error: unknown) {
                if (!cancelled) {
                    resetEditorState();
                    setLoadError(error);
                }
            } finally {
                if (!cancelled) {
                    setIsLoading(false);
                }
            }
        };

        load();

        return () => {
            cancelled = true;
        };
    }, [hydrateFiles, loadAttempt, resetEditorState, updateSceneState, whiteboardId]);

    const handleChange = useCallback((elements: WhiteboardElements, appState: WhiteboardAppState, files?: WhiteboardFiles) => {
        currentElementsRef.current = elements;
        currentAppStateRef.current = appState;
        if (files) {
            currentFilesRef.current = files;
        }

        const incomingTitle = typeof appState['name'] === 'string' ? appState['name'] : null;
        if (incomingTitle && incomingTitle !== titleRef.current) {
            titleRef.current = incomingTitle;

            if (titleSaveTimerRef.current) {
                clearTimeout(titleSaveTimerRef.current);
            }

            titleSaveTimerRef.current = setTimeout(() => {
                updateWhiteboard({
                    path: { whiteboardId },
                    body: { title: incomingTitle }
                }).catch(() => {
                    sileo.error({ title: 'Failed to rename whiteboard' });
                });
            }, TITLE_SAVE_DEBOUNCE_MS);
        }
    }, [updateWhiteboard, whiteboardId]);

    const mergeRemoteState = useCallback(async (
        elements: WhiteboardElements,
        appState: WhiteboardAppState,
        elementOrder?: string[]
    ) => {
        const files = await hydrateFiles(elements);
        const nextState = {
            elements: mergeWhiteboardElements(currentElementsRef.current, elements, elementOrder),
            appState: mergeWhiteboardAppState(currentAppStateRef.current, appState),
            files
        } satisfies WhiteboardStoredScene;

        updateSceneState(nextState);
        return nextState;
    }, [hydrateFiles, updateSceneState]);

    useEffect(() => {
        return () => {
            if (titleSaveTimerRef.current) {
                clearTimeout(titleSaveTimerRef.current);
            }
        };
    }, []);

    const generateIdForFile = useCallback(async (file: File): Promise<string> => {
        const assetId = await uploadAsset(whiteboardId, file);
        ownedFileIdsRef.current.add(assetId);
        return assetId;
    }, [whiteboardId]);

    const prepareImageAsset = useCallback(async (file: File): Promise<PreparedWhiteboardImageAsset | null> => {
        try {
            const assetId = await uploadAsset(whiteboardId, file);
            const preparedAsset = await createWhiteboardImageAsset(assetId, file);

            ownedFileIdsRef.current.add(assetId);
            currentFilesRef.current = {
                ...currentFilesRef.current,
                [assetId]: preparedAsset
            };

            return preparedAsset;
        } catch {
            sileo.error({ title: 'Failed to upload asset' });
            return null;
        }
    }, [whiteboardId]);

    return {
        whiteboard,
        initialState,
        isLoading,
        loadError,
        reload,
        handleChange,
        mergeRemoteState,
        generateIdForFile,
        prepareImageAsset,
        ownedFileIdsRef
    };
};

export default useWhiteboardEditor;
