import { useEditorStore } from '@/modules/canvas/store/editor';
import { useEffect, useRef, useState } from 'react';

import type { KeyboardEvent, PointerEvent, RefObject } from 'react';

interface UseTimelineScrubberParams {
    trackRef: RefObject<HTMLDivElement | null>;
    rangedTimesteps: number[];
    // One frame's share of the track's width; past the last frame the pointer stays on it.
    frameStep: number;
}

export const indexAtClientX = (track: HTMLElement, clientX: number, count: number, frameStep: number): number => {
    const box = track.getBoundingClientRect();
    if (box.width <= 0 || frameStep <= 0) return 0;
    const index = Math.round((clientX - box.left) / box.width / frameStep);
    return Math.min(count - 1, Math.max(0, index));
};

const useTimelineScrubber = ({ trackRef, rangedTimesteps, frameStep }: UseTimelineScrubberParams) => {
    const setCurrentTimestep = useEditorStore((state) => state.setCurrentTimestep);

    const isDraggingRef = useRef(false);
    const [isDragging, setIsDragging] = useState(false);
    const pendingScrubRafRef = useRef<number | null>(null);
    const pendingScrubClientXRef = useRef<number | null>(null);

    useEffect(() => () => {
        if (pendingScrubRafRef.current !== null) {
            window.cancelAnimationFrame(pendingScrubRafRef.current);
        }
    }, []);

    const scrubAtClientX = (clientX: number) => {
        const track = trackRef.current;
        if (!track || rangedTimesteps.length === 0) return;
        setCurrentTimestep(rangedTimesteps[indexAtClientX(track, clientX, rangedTimesteps.length, frameStep)]);
    };

    const scheduleScrub = (clientX: number) => {
        pendingScrubClientXRef.current = clientX;
        if (pendingScrubRafRef.current !== null) return;
        pendingScrubRafRef.current = window.requestAnimationFrame(() => {
            pendingScrubRafRef.current = null;
            const pending = pendingScrubClientXRef.current;
            pendingScrubClientXRef.current = null;
            if (pending !== null) scrubAtClientX(pending);
        });
    };

    const stopDragging = (event: PointerEvent<HTMLDivElement>) => {
        if (!isDraggingRef.current) return;
        isDraggingRef.current = false;
        setIsDragging(false);
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
        }
    };

    const rulerHandlers = {
        onPointerDown: (event: PointerEvent<HTMLDivElement>) => {
            if (event.button !== 0) return;
            isDraggingRef.current = true;
            setIsDragging(true);
            event.currentTarget.setPointerCapture(event.pointerId);
            scrubAtClientX(event.clientX);
        },

        onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
            if (isDraggingRef.current) scheduleScrub(event.clientX);
        },

        onPointerUp: stopDragging,
        onPointerCancel: stopDragging,

        // The keys step as the transport buttons do; clicking or dragging picks any tick.
        onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => {
            const { stepTimestep, seekTimestep } = useEditorStore.getState();
            const actionByKey: Record<string, (() => void) | undefined> = {
                ArrowLeft: () => stepTimestep(-1),
                ArrowDown: () => stepTimestep(-1),
                ArrowRight: () => stepTimestep(1),
                ArrowUp: () => stepTimestep(1),
                Home: () => seekTimestep('first'),
                End: () => seekTimestep('last')
            };
            const action = actionByKey[event.key];
            if (!action) return;

            event.preventDefault();
            action();
        }
    };

    return {
        isDragging,
        rulerHandlers
    };
};

export default useTimelineScrubber;
