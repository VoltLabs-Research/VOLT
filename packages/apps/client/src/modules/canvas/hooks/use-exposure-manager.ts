import useCanvasAnalysisStatus from './use-canvas-analysis-status';
import { CanvasAnalysisStatusEnum } from '../utils/analysis-status';
import { isRenderableSceneExport } from '../utils/plugin-exposure-export';

import {
    invalidateSceneArtifacts,
    useSceneArtifactsQueries
} from '@/modules/trajectory/hooks/scene-artifacts/queries';
import { canvasCopy } from '@/modules/canvas/i18n/errors';
import { ErrorSurface } from '@/shared/contracts/errors';
import { isAccessDeniedError, reportError } from '@/shared/errors/core/report-error';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { RenderableExposure } from '@/modules/plugin/hooks/plugin/use-plugin-selectors';
import type { ListSceneArtifactsInput } from '@/modules/trajectory/api/services/scene-artifacts-service';

type ExposureLoadState = 'idle' | 'loading' | 'loaded' | 'error';

export interface ExposureEntry {
    state: ExposureLoadState;
    exposures: RenderableExposure[];
    error?: unknown;
}

export const DEFAULT_ENTRY: ExposureEntry = {
    state: 'idle',
    exposures: []
};

interface UseExposureManagerProps {
    trajectoryId?: string;
}

interface UseExposureManagerReturn {
    exposureEntries: Map<string, ExposureEntry>;
    getEntry: (analysisId: string) => ExposureEntry;
    loadExposuresForAnalysis: (analysisId: string) => Promise<void>;
    resetEntries: () => void;
}

const buildParams = (trajectoryId: string, analysisId: string): ListSceneArtifactsInput => ({
    trajectoryId,
    analysisId,
    sourceType: 'plugin-exposure',
    projection: 'renderable-exposures',
    limit: 1000
});

const useExposureManager = ({ trajectoryId }: UseExposureManagerProps): UseExposureManagerReturn => {
    const [trackedAnalysisIds, setTrackedAnalysisIds] = useState<Set<string>>(new Set());
    const trackedIdsRef = useRef(trackedAnalysisIds);
    trackedIdsRef.current = trackedAnalysisIds;

    const reportedErrorsRef = useRef<Set<string>>(new Set());

    const analysisIdArray = useMemo(
        () => Array.from(trackedAnalysisIds),
        [trackedAnalysisIds]
    );

    const queryResults = useSceneArtifactsQueries(
        analysisIdArray.map((analysisId) => buildParams(trajectoryId!, analysisId))
    );

    useEffect(() => {
        for (let i = 0; i < analysisIdArray.length; i++) {
            const analysisId = analysisIdArray[i];
            const result = queryResults[i];

            if (result.error && !reportedErrorsRef.current.has(analysisId)) {
                reportedErrorsRef.current.add(analysisId);
                // The canvas tells a refused trajectory apart on its own; a toast per analysis says nothing more.
                if (!isAccessDeniedError(result.error)) {
                    reportError(result.error, {
                        surface: ErrorSurface.Toast,
                        fallbackTitle: 'Failed to load exposures',
                        copy: canvasCopy
                    });
                }
            }

            if (!result.error && reportedErrorsRef.current.has(analysisId)) {
                reportedErrorsRef.current.delete(analysisId);
            }
        }
    }, [analysisIdArray, queryResults]);

    const { statusMap } = useCanvasAnalysisStatus({
        trajectoryId,
        enabled: !!trajectoryId
    });
    const prevStatusesRef = useRef<Map<string, string>>(new Map());

    useEffect(() => {
        if (!trajectoryId) return;
        const prev = prevStatusesRef.current;
        const next = new Map<string, string>();
        let hasNewCompletion = false;

        for (const analysisId of trackedIdsRef.current) {
            const current = statusMap.get(analysisId)?.status;
            if (current) next.set(analysisId, current);
            if (current === CanvasAnalysisStatusEnum.Completed
                && prev.get(analysisId)
                && prev.get(analysisId) !== CanvasAnalysisStatusEnum.Completed) {
                hasNewCompletion = true;
            }
        }

        if (hasNewCompletion) {
            void invalidateSceneArtifacts();
        }
        prevStatusesRef.current = next;
    }, [statusMap, trajectoryId]);

    const exposureEntries = useMemo(() => {
        const map = new Map<string, ExposureEntry>();

        for (let i = 0; i < analysisIdArray.length; i++) {
            const analysisId = analysisIdArray[i];
            const result = queryResults[i];

            const page = result.data;
            const exposures = ((page?.items ?? []) as RenderableExposure[])
                .filter((exposure) => isRenderableSceneExport(exposure.export));

            if (result.error) {
                map.set(analysisId, {
                    state: 'error',
                    exposures,
                    error: result.error
                });
            } else if (page) {
                map.set(analysisId, {
                    state: 'loaded',
                    exposures
                });
            } else if (result.loading) {
                map.set(analysisId, {
                    state: 'loading',
                    exposures: []
                });
            } else {
                map.set(analysisId, DEFAULT_ENTRY);
            }
        }

        return map;
    }, [analysisIdArray, queryResults]);

    const exposureEntriesRef = useRef(exposureEntries);
    exposureEntriesRef.current = exposureEntries;

    const getEntry = useCallback((analysisId: string): ExposureEntry => {
        return exposureEntriesRef.current.get(analysisId) ?? DEFAULT_ENTRY;
    }, []);

    const resetEntries = useCallback(() => {
        reportedErrorsRef.current.clear();
        setTrackedAnalysisIds(new Set());
    }, []);

    const queryResultsRef = useRef(queryResults);
    queryResultsRef.current = queryResults;

    const loadExposuresForAnalysis = useCallback(async (analysisId: string) => {
        if (!trajectoryId) return;

        if (trackedIdsRef.current.has(analysisId)) {
            const result = queryResultsRef.current[Array.from(trackedIdsRef.current).indexOf(analysisId)];
            if (result?.error) {
                reportedErrorsRef.current.delete(analysisId);
                result.reload();
            }
            return;
        }

        setTrackedAnalysisIds((prev) => {
            const next = new Set(prev);
            next.add(analysisId);
            return next;
        });
    }, [trajectoryId]);

    return {
        exposureEntries,
        getEntry,
        loadExposuresForAnalysis,
        resetEntries
    };
};

export default useExposureManager;
