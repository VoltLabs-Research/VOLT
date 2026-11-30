import {
    extractTrajectoryTimesteps,
    getNearestTimestep,
    getSelectedTimestepsForAnalysis,
    resolveTimestepForAnalysis
} from '../../utils/selected-timestep-analysis';
import { findCachedAnalysisById } from '@/modules/analysis/services/cache';
import { isTrajectoryCompleted } from '@/modules/trajectory/utils/trajectory-status';
import { useEditorStore } from '@/modules/canvas/store/editor';
import { useScreenshotStore } from '@/modules/canvas/store/use-screenshot-store';
import { DEFAULT_SCENE } from '@/modules/fractal/utils/scene-utils';
import { useCanvasBootstrapQuery, useCanvasTrajectoryQuery } from '@/modules/canvas/hooks/queries';
import useCanvasTrajectoryAnalyses from '@/modules/canvas/hooks/use-canvas-trajectory-analyses';
import useAccessDenied, { createAccessDeniedRetry } from '@/shared/ui/hooks/use-access-denied';
import useCanvasUrlState from '../../hooks/use-canvas-url-state';
import { useEffect, useMemo, useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';

const useCanvasCoordinator = ({ trajectoryId }: { trajectoryId?: string }) => {
    const { analysisId, requestedTimestep, setAnalysisId } = useCanvasUrlState();
    const { accessDenied, accessDeniedMessage, checkAccessDeniedError } = useAccessDenied();
    const shouldFetch = Boolean(trajectoryId);

    const bootstrapQuery = useCanvasBootstrapQuery(
        { trajectoryId: trajectoryId ?? '' },
        {
            enabled: shouldFetch,
            retry: createAccessDeniedRetry(checkAccessDeniedError)
        }
    );

    const trajectoryQuery = useCanvasTrajectoryQuery(
        { trajectoryId: trajectoryId ?? '' },
        {
            enabled: shouldFetch,
            refetchOnMount: 'always',
            retry: createAccessDeniedRetry(checkAccessDeniedError)
        }
    );

    const analysesQuery = useCanvasTrajectoryAnalyses(trajectoryId, { enabled: shouldFetch });

    const {
        currentTimestep,
        setCurrentTimestep,
        setTimelineTimesteps,
        setActiveScene,
        resetModel,
        resetPlayback
    } = useEditorStore(useShallow((state) => ({
        currentTimestep: state.currentTimestep,
        setCurrentTimestep: state.setCurrentTimestep,
        setTimelineTimesteps: state.setTimelineTimesteps,
        setActiveScene: state.setActiveScene,
        resetModel: state.resetModel,
        resetPlayback: state.resetPlayback
    })));

    const trajectory = trajectoryQuery.data ?? null;
    const isLoading = trajectoryQuery.isLoading || bootstrapQuery.isLoading;

    const analyses = useMemo(() => {
        return analysesQuery.data?.data ?? [];
    }, [analysesQuery.data]);

    const trajectoryTimesteps = useMemo(() => extractTrajectoryTimesteps(trajectory), [trajectory]);
    const selectedAnalysis = useMemo(() => {
        if (!analysisId) {
            return undefined;
        }

        return findCachedAnalysisById({
            analysisId,
            trajectoryId,
            fallbackAnalyses: analyses.length > 0 ? analyses : (trajectory?.analysis ?? [])
        });
    }, [analyses, analysisId, trajectory?.analysis, trajectoryId]);
    // The frames the analysis on screen covers, when it covers only some of the trajectory's.
    const selectedAnalysisTimesteps = useMemo(() => {
        return getSelectedTimestepsForAnalysis(selectedAnalysis, trajectoryTimesteps);
    }, [selectedAnalysis, trajectoryTimesteps]);
    const timelineScopeKey = useMemo(() => {
        return [
            trajectory?._id ?? trajectoryId ?? 'no-trajectory',
            analysisId ?? 'no-analysis',
            trajectoryTimesteps.join(',')
        ].join('|');
    }, [trajectory?._id, trajectoryId, analysisId, trajectoryTimesteps]);
    const isAwaitingSelectedAnalysis = Boolean(analysisId && analysesQuery.isLoading && !selectedAnalysis);
    // Until the analysis in the URL is known there is no telling which frame to open on; then the
    // canvas opens on one of the frames it covers.
    const resolvedCurrentTimestep = isAwaitingSelectedAnalysis
        ? undefined
        : getNearestTimestep(
            currentTimestep,
            currentTimestep === undefined && selectedAnalysisTimesteps ? selectedAnalysisTimesteps : trajectoryTimesteps
        );
    const previousTimelineScopeKeyRef = useRef<string>('');
    const previousRequestedTimestepKeyRef = useRef<string>('');

    useEffect(() => {
        if (isAwaitingSelectedAnalysis || previousTimelineScopeKeyRef.current === timelineScopeKey) {
            return;
        }

        previousTimelineScopeKeyRef.current = timelineScopeKey;
        resetPlayback({ preserveTimestep: true });
    }, [isAwaitingSelectedAnalysis, timelineScopeKey, resetPlayback]);

    useEffect(() => {
        if (!trajectory || isAwaitingSelectedAnalysis) {
            return;
        }

        if (resolvedCurrentTimestep === undefined || resolvedCurrentTimestep === currentTimestep) {
            return;
        }

        setCurrentTimestep(resolvedCurrentTimestep);
    }, [trajectory, isAwaitingSelectedAnalysis, resolvedCurrentTimestep, currentTimestep, setCurrentTimestep]);

    // The one place the canvas's frames are set: playback, stepping and seeking all go through them.
    useEffect(() => {
        setTimelineTimesteps(trajectoryTimesteps, selectedAnalysisTimesteps);
    }, [setTimelineTimesteps, trajectoryTimesteps, selectedAnalysisTimesteps]);

    // The analysis on screen holds the timestep to the frames it covers: choosing it moves to the
    // nearest of them, and picking a frame it does not cover leaves it for the trajectory alone.
    const coverageRef = useRef<{ analysisId?: string; timestep?: number }>({});
    useEffect(() => {
        const previous = coverageRef.current;
        const scopedAnalysisId = selectedAnalysis?._id;
        coverageRef.current = {
            analysisId: scopedAnalysisId,
            timestep: resolvedCurrentTimestep
        };

        if (resolvedCurrentTimestep === undefined || !selectedAnalysisTimesteps) return;
        if (selectedAnalysisTimesteps.includes(resolvedCurrentTimestep)) return;

        if (previous.analysisId !== scopedAnalysisId) {
            const nearest = resolveTimestepForAnalysis(selectedAnalysisTimesteps, resolvedCurrentTimestep);
            if (nearest !== undefined) setCurrentTimestep(nearest);
            return;
        }

        if (previous.timestep === resolvedCurrentTimestep) return;
        if (useScreenshotStore.getState().isFigureBatchActive) return;
        setActiveScene(DEFAULT_SCENE);
        setAnalysisId(undefined, { replace: true });
    }, [resolvedCurrentTimestep, selectedAnalysis?._id, selectedAnalysisTimesteps, setActiveScene, setAnalysisId, setCurrentTimestep]);

    useEffect(() => {
        if (!trajectory || isAwaitingSelectedAnalysis) {
            return;
        }

        if (requestedTimestep === undefined) {
            previousRequestedTimestepKeyRef.current = '';
            return;
        }

        const requestedTimestepKey = `${requestedTimestep}|${trajectoryTimesteps.join(',')}`;
        if (previousRequestedTimestepKeyRef.current === requestedTimestepKey) {
            return;
        }

        previousRequestedTimestepKeyRef.current = requestedTimestepKey;
        const nextTimestep = getNearestTimestep(requestedTimestep, trajectoryTimesteps);
        if (nextTimestep === undefined || nextTimestep === currentTimestep) {
            return;
        }

        setCurrentTimestep(nextTimestep);
    }, [
        trajectoryTimesteps,
        currentTimestep,
        isAwaitingSelectedAnalysis,
        requestedTimestep,
        setCurrentTimestep,
        trajectory
    ]);

    const prevTrajectoryStatusRef = useRef<string | undefined>(undefined);

    useEffect(() => {
        if (trajectory?._id && trajectory.status) {
            if (isTrajectoryCompleted(trajectory.status)
                && !isTrajectoryCompleted(prevTrajectoryStatusRef.current)) {
                resetModel();
            }

            prevTrajectoryStatusRef.current = trajectory.status;
        }
    }, [trajectory?._id, trajectory?.status, resetModel]);

    return {
        trajectory,
        availableTimesteps: trajectoryTimesteps,
        selectedAnalysisTimesteps,
        currentTimestep: resolvedCurrentTimestep,
        isLoading,
        analyses,
        isAnalysesLoading: analysesQuery.isLoading,
        error: trajectoryQuery.error?.message ?? null,
        access: bootstrapQuery.data?.access ?? null,
        accessDenied,
        accessDeniedMessage
    };
};

export default useCanvasCoordinator;
