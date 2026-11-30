import { useCallback } from 'react';

import { SOCKET_ANALYSIS_EVENTS } from '@/modules/socket/events/analysis';
import useSocketEvent from '@/modules/socket/hooks/use-socket-event';
import { removeAnalysisCaches, updateAnalysisStatusCaches } from '../services/cache';
import {
    invalidateSceneArtifacts,
    removeSceneArtifactsForAnalysisFromCache
} from '@/modules/trajectory/hooks/scene-artifacts/queries';
import { invalidate } from '@pollium/readable-react/query/useMutation';
import { analysisRoutes } from '@volt/contracts/modules/analysis/routes';
import type {
    AnalysisDeletedSocketPayload,
    AnalysisStatusChangedSocketPayload
} from '@/modules/socket/events/analysis';

// The patch shows the new status at once; the refresh brings what the frame does not carry.
const useAnalysisStatusSocketSync = (): void => {
    const handleStatusChanged = useCallback(({ analysisId, status, totalFrames }: AnalysisStatusChangedSocketPayload) => {
        updateAnalysisStatusCaches({
            analysisId,
            status,
            totalFrames
        });

        void invalidate(analysisRoutes.listByTeamId, analysisRoutes.getById);
    }, []);

    const handleDeleted = useCallback(({ analysisId }: AnalysisDeletedSocketPayload) => {
        removeAnalysisCaches(analysisId);
        removeSceneArtifactsForAnalysisFromCache(analysisId);
        void invalidate(analysisRoutes.listByTeamId);
        void invalidateSceneArtifacts();
    }, []);

    useSocketEvent<AnalysisStatusChangedSocketPayload>(SOCKET_ANALYSIS_EVENTS.STATUS_CHANGED, handleStatusChanged);
    useSocketEvent<AnalysisDeletedSocketPayload>(SOCKET_ANALYSIS_EVENTS.DELETED, handleDeleted);
};

export default useAnalysisStatusSocketSync;
