import {
    updateAnalysisExecutionCaches,
    updateAnalysisStatusCaches
} from '@/modules/analysis/services/cache';
import { invalidateSceneArtifacts } from '@/modules/trajectory/hooks/scene-artifacts/queries';
import { AnalysisStatus, normalizeCanvasAnalysisStatus } from '../utils/analysis-status';
import { isRunningJobStatus } from '@/modules/jobs/utils/job-status-semantics';
import { resolveJobAnalysisId } from '../utils/analysis-job-status';
import { invalidate } from '@pollium/readable-react/query/useMutation';
import { analysisRoutes } from '@volt/contracts/modules/analysis/routes';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import { SOCKET_ANALYSIS_EVENTS } from '@/modules/socket/events/analysis';
import { SOCKET_SCENE_ARTIFACT_EVENTS } from '@/modules/socket/events/trajectory';
import { SOCKET_TEAM_EVENTS } from '@/modules/socket/events/team';
import useSocketEvent from '@/modules/socket/hooks/use-socket-event';
import { useCanvasCanCollaborate } from '@/modules/canvas/api/access/use-canvas-access-store';
import { useCallback } from 'react';

import type { Analysis } from '@volt/contracts/modules/analysis/domain';
import type { Job } from '@volt/contracts/modules/jobs/domain';

type AnalysisDeletedSocketPayload = {
    analysisId: string;
    trajectoryId: string;
};

export type AnalysisStatusSocketPayload = {
    analysisId: string;
    trajectoryId: string;
    status: string;
    totalFrames?: number;
    failedFrames?: number;
    artifactStatus?: Analysis['artifactStatus'];
    expectedArtifacts?: Analysis['expectedArtifacts'];
    stages?: Analysis['stages'];
    childAnalyses?: Analysis['childAnalyses'];
};

type AnalysisStageSocketPayload = Omit<AnalysisStatusSocketPayload, 'status' | 'totalFrames' | 'failedFrames'>;

type SceneArtifactUpsertedSocketPayload = {
    trajectoryId: string;
};

interface UseSidebarSceneSocketSyncInput {
    trajectoryId?: string;
    analyses: Analysis[];
    applyDeletedAnalysisLocally: (analysisId: string) => void;
    announceAnalysisStatus: (payload: AnalysisStatusSocketPayload) => void;
}

const useSidebarSceneSocketSync = ({
    trajectoryId,
    analyses,
    applyDeletedAnalysisLocally,
    announceAnalysisStatus
}: UseSidebarSceneSocketSyncInput): void => {
    const canCollaborate = useCanvasCanCollaborate();
    const enabled = !!trajectoryId && canCollaborate;

    const handleAnalysisDeleted = useCallback((payload: AnalysisDeletedSocketPayload) => {
        if (payload.trajectoryId !== trajectoryId) return;

        applyDeletedAnalysisLocally(payload.analysisId);
        void invalidate(analysisRoutes.listByTeamId, trajectoryRoutes.canvasAnalyses);
        void invalidateSceneArtifacts();
    }, [applyDeletedAnalysisLocally, trajectoryId]);

    const patchAnalysisStatus = useCallback((payload: AnalysisStatusSocketPayload) => {
        if (payload.trajectoryId !== trajectoryId) return;

        // An analysis the canvas has not listed yet, one a run just started say, comes with the list.
        if (!analyses.some((analysis) => analysis._id === payload.analysisId)) {
            void invalidate(analysisRoutes.listByTeamId, trajectoryRoutes.canvasAnalyses);
            return;
        }

        const status = normalizeCanvasAnalysisStatus(payload.status);
        if (!status) return;

        updateAnalysisStatusCaches({
            analysisId: payload.analysisId,
            status,
            totalFrames: payload.totalFrames,
            artifactStatus: payload.artifactStatus,
            expectedArtifacts: payload.expectedArtifacts,
            stages: payload.stages,
            childAnalyses: payload.childAnalyses
        });
    }, [trajectoryId, analyses]);

    const handleJobUpdated = useCallback((job: Job) => {
        const analysisId = resolveJobAnalysisId(job);
        if (!analysisId) return;

        if (!isRunningJobStatus(job.status)) return;

        patchAnalysisStatus({
            analysisId,
            trajectoryId: job.trajectoryId,
            status: AnalysisStatus.Running
        });
    }, [patchAnalysisStatus]);

    const handleAnalysisStatusChanged = useCallback((payload: AnalysisStatusSocketPayload) => {
        patchAnalysisStatus(payload);
        announceAnalysisStatus(payload);
    }, [patchAnalysisStatus, announceAnalysisStatus]);

    const handleAnalysisStageChanged = useCallback((payload: AnalysisStageSocketPayload) => {
        if (payload.trajectoryId !== trajectoryId) return;

        updateAnalysisExecutionCaches({
            analysisId: payload.analysisId,
            artifactStatus: payload.artifactStatus,
            expectedArtifacts: payload.expectedArtifacts,
            stages: payload.stages,
            childAnalyses: payload.childAnalyses
        });

        if (payload.expectedArtifacts?.some((artifact) => artifact.status === 'ready')) {
            void invalidateSceneArtifacts();
        }
    }, [trajectoryId]);

    const handleSceneArtifactUpserted = useCallback((payload: SceneArtifactUpsertedSocketPayload) => {
        if (payload.trajectoryId !== trajectoryId) return;
        void invalidateSceneArtifacts();
    }, [trajectoryId]);

    useSocketEvent(SOCKET_ANALYSIS_EVENTS.DELETED, handleAnalysisDeleted, { enabled });
    useSocketEvent(SOCKET_TEAM_EVENTS.JOB_UPDATED, handleJobUpdated, { enabled });
    useSocketEvent(SOCKET_ANALYSIS_EVENTS.STATUS_CHANGED, handleAnalysisStatusChanged, { enabled });
    useSocketEvent(SOCKET_ANALYSIS_EVENTS.STAGE_CHANGED, handleAnalysisStageChanged, { enabled });
    useSocketEvent(SOCKET_SCENE_ARTIFACT_EVENTS.UPSERTED, handleSceneArtifactUpserted, { enabled });
};

export default useSidebarSceneSocketSync;
