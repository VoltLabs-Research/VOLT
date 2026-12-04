import useSocketEvent from '@/modules/socket/hooks/use-socket-event';
import useSocketRoom from '@/modules/socket/hooks/use-socket-room';
import { SOCKET_ANALYSIS_EVENTS } from '@/modules/socket/events/analysis';
import { canvasRoute, useCanvasAccessStore, useCanvasCanCollaborate } from '@/modules/canvas/api/access/use-canvas-access-store';
import { canvasCopy } from '@/modules/canvas/i18n/errors';
import { resolveErrorTitle } from '@/shared/errors/core/report-error';
import { call } from '@pollium/readable-react/http/call';
import { analysisRoutes } from '@volt/contracts/modules/analysis/routes';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import { useEffect, useRef, useState } from 'react';

import type { AnalysisFrameLogResponse, AnalysisFrameLogStatus } from '@volt/contracts/modules/analysis/domain';
import type { ExecutionLogSegment as AnalysisLogSegment } from '@volt/contracts/modules/cluster/daemon-events';

interface AnalysisLogChunkEvent {
    analysisId: string;
    timestep: number;
    cursor: string | null;
    segments: AnalysisLogSegment[];
    sealed: boolean;
    status: AnalysisFrameLogStatus;
    truncated: boolean;
}

interface UseAnalysisFrameLogOptions {
    analysisId?: string;
    timestep?: number;
    active: boolean;
    live?: boolean;
}

interface UseAnalysisFrameLogResult {
    isLoading: boolean;
    error: string | null;
    segments: AnalysisLogSegment[];
    nextCursor: string | null;
}

const initialState: UseAnalysisFrameLogResult = {
    isLoading: false,
    error: null,
    segments: [],
    nextCursor: null
};

const useAnalysisFrameLog = ({
    analysisId,
    timestep,
    active,
    live = false
}: UseAnalysisFrameLogOptions): UseAnalysisFrameLogResult => {
    const canCollaborate = useCanvasCanCollaborate();
    // The route follows the access mode, which the canvas learns after it opens.
    const accessMode = useCanvasAccessStore((state) => state.mode);
    const [state, setState] = useState<UseAnalysisFrameLogResult>(initialState);
    const [hasLoadedInitial, setHasLoadedInitial] = useState(false);
    // Whether the frame's log can still grow: it was not sealed when read, or its frame has run since.
    // Once followed it stays followed until the frame changes, so the lines a frame writes after it
    // stops running (its last output, its artifact uploads) arrive without a reload.
    const [following, setFollowing] = useState(false);
    const cursorRef = useRef<string | null>(null);

    useEffect(() => {
        cursorRef.current = state.nextCursor;
    }, [state.nextCursor]);

    useEffect(() => {
        if (!active || !analysisId || timestep === undefined) {
            setState(initialState);
            setHasLoadedInitial(false);
            setFollowing(false);
            cursorRef.current = null;
            return;
        }

        let cancelled = false;

        setState((current) => ({
            ...current,
            isLoading: true,
            error: null,
            segments: [],
            nextCursor: null
        }));
        setHasLoadedInitial(false);
        setFollowing(false);
        cursorRef.current = null;

        const trajectoryId = useCanvasAccessStore.getState().trajectoryId ?? '';
        // The public twin carries the trajectory in its path; the team's reads it from the analysis.
        call(canvasRoute(analysisRoutes.getFrameLog, trajectoryRoutes.canvasFrameLog), {
            path: { trajectoryId, analysisId, timestep }
        }).then((response: AnalysisFrameLogResponse) => {
            if (cancelled) {
                return;
            }

            cursorRef.current = response.nextCursor;
            setState({
                isLoading: false,
                error: null,
                segments: response.segments,
                nextCursor: response.nextCursor
            });
            setFollowing(!response.sealed);
            setHasLoadedInitial(true);
        }).catch((error: unknown) => {
            if (cancelled) {
                return;
            }

            setState({
                ...initialState,
                isLoading: false,
                error: resolveErrorTitle(error, 'Failed to load frame log', canvasCopy)
            });
            setFollowing(true);
            setHasLoadedInitial(true);
        });

        return () => {
            cancelled = true;
        };
    }, [active, analysisId, timestep, accessMode]);

    useSocketEvent<AnalysisLogChunkEvent>(SOCKET_ANALYSIS_EVENTS.LOG_CHUNK, (event) => {
        if (!active || event.analysisId !== analysisId || event.timestep !== timestep) {
            return;
        }

        cursorRef.current = event.cursor;
        setState((current) => ({
            ...current,
            isLoading: false,
            error: null,
            segments: current.segments.concat(event.segments),
            nextCursor: event.cursor
        }));
    }, {
        enabled: active && canCollaborate && hasLoadedInitial && !!analysisId && timestep !== undefined
    });

    // A sealed log whose frame runs again (a retry) is followed from then on.
    useEffect(() => {
        if (live && hasLoadedInitial) {
            setFollowing(true);
        }
    }, [live, hasLoadedInitial]);

    const liveSubscribeEnabled = active && canCollaborate && following && hasLoadedInitial && !!analysisId && timestep !== undefined;
    const liveRoomKey = liveSubscribeEnabled && analysisId && timestep !== undefined
        ? `${analysisId}:${timestep}`
        : null;

    useSocketRoom({
        joinEvent: SOCKET_ANALYSIS_EVENTS.LOG_SUBSCRIBE,
        leaveEvent: SOCKET_ANALYSIS_EVENTS.LOG_UNSUBSCRIBE,
        roomKey: liveRoomKey,
        buildJoinPayload: () => (analysisId && timestep !== undefined)
            ? {
                analysisId,
                timestep,
                afterCursor: cursorRef.current ?? undefined
            }
            : null,
        buildLeavePayload: () => (analysisId && timestep !== undefined)
            ? {
                analysisId,
                timestep
            }
            : null,
        enabled: liveSubscribeEnabled
    });

    return state;
};

export default useAnalysisFrameLog;
