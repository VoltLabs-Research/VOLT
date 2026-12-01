import {
    nearestTimestep,
    resolvePlaybackSequence,
    resolveRangedTimesteps,
    stepThroughTimesteps
} from '@/modules/canvas/utils/timeline-range';

import { isAbortError, reportError } from '@/shared/errors/core/report-error';

import type { EditorStore } from './types';
import type { PlaybackState, PlaybackStore, PlaybackTimelineParams } from '@/modules/fractal/contracts/editor/scene-types';
import type { StateCreator } from 'zustand';

type PlaybackSliceSet = Parameters<StateCreator<EditorStore, [], [], PlaybackStore>>[0];
type PlaybackSliceGet = Parameters<StateCreator<EditorStore, [], [], PlaybackStore>>[1];

const DEFAULT_PLAY_SPEED = 1;
const MIN_PLAY_SPEED = 0.1;
const MAX_PLAY_SPEED = 10;
const DEFAULT_TARGET_FPS = 10;
const MAX_CATCHUP_MS = 500;
// Playback caches at most this many frames ahead before it starts.
const MAX_PRELOAD_FRAMES = 100;

let _preloadAbortController: AbortController | null = null;

interface PlaybackRuntime {
    generation: number;
    lastFrameTime: number;
}

const createInitialRuntime = (): PlaybackRuntime => ({
    generation: 0,
    lastFrameTime: 0
});

let _runtime: PlaybackRuntime = createInitialRuntime();

const createInitialState = (): PlaybackState => ({
    isPlaying: false,
    playSpeed: DEFAULT_PLAY_SPEED,
    currentTimestep: undefined,
    isPreloading: false,
    didPreload: false,
    preloadProgress: 0,
    preloadedTimesteps: [],
    preloadTotal: 0,
    rangeStart: undefined,
    rangeEnd: undefined,
    targetFps: DEFAULT_TARGET_FPS,
    trajectoryTimesteps: [],
    analysisTimesteps: undefined
});

// The frames playback, stepping and seeking go through: the analysis on screen's own frames when
// it covers only some, within the range. Leaving them is a deliberate pick of another frame.
export const selectPlaybackTimesteps = (state: Pick<
    PlaybackState,
    'trajectoryTimesteps' | 'analysisTimesteps' | 'rangeStart' | 'rangeEnd'
>): number[] => resolveRangedTimesteps(
    state.analysisTimesteps ?? state.trajectoryTimesteps,
    state.rangeStart,
    state.rangeEnd
);

// Playback counts as running from the moment Play starts caching frames.
export const selectIsPlaybackActive = (state: Pick<PlaybackState, 'isPlaying' | 'isPreloading'>): boolean => (
    state.isPlaying || Boolean(state.isPreloading)
);

const sameTimesteps = (left: number[] | undefined, right: number[] | undefined): boolean => (
    left === right
    || (left !== undefined && right !== undefined
        && left.length === right.length && left.every((timestep, index) => timestep === right[index]))
);

const cancelPreloading = () => {
    if (_preloadAbortController) {
        _preloadAbortController.abort();
        _preloadAbortController = null;
    }
};

const advancePlaybackGeneration = (): number => {
    _runtime.generation += 1;
    _runtime.lastFrameTime = 0;
    return _runtime.generation;
};

const updateCurrentTimestep = (timestep: number, set: PlaybackSliceSet, get: PlaybackSliceGet) => {
    if (get().currentTimestep === timestep) {
        return;
    }

    set({ currentTimestep: timestep });
    get().clearTimestepScopedScenes();
};

// After the range changes, a current timestep left outside it moves to the nearest frame inside.
const keepCurrentTimestepInRange = (set: PlaybackSliceSet, get: PlaybackSliceGet) => {
    const { currentTimestep, rangeStart, rangeEnd } = get();
    if (currentTimestep === undefined) return;
    const insideRange = (rangeStart === undefined || currentTimestep >= rangeStart)
        && (rangeEnd === undefined || currentTimestep <= rangeEnd);
    if (insideRange) return;
    const target = nearestTimestep(selectPlaybackTimesteps(get()), currentTimestep);
    if (target !== undefined) updateCurrentTimestep(target, set, get);
};

export const resolveFrameDelayMs = (playSpeed: number, targetFps: number): number => {
    const effectiveFps = playSpeed * targetFps;
    if (effectiveFps <= 0) {
        return Number.POSITIVE_INFINITY;
    }

    return 1000 / effectiveFps;
};

export const createPlaybackSlice: StateCreator<EditorStore, [], [], PlaybackStore> = (set, get) => ({
    ...createInitialState(),

    stopPlayback() {
        cancelPreloading();
        advancePlaybackGeneration();
        set({
            isPlaying: false,
            isPreloading: false,
            preloadProgress: 0,
            preloadedTimesteps: [],
            preloadTotal: 0
        });
    },

    togglePlay({ trajectoryId }: PlaybackTimelineParams) {
        const { didPreload } = get();
        if (selectIsPlaybackActive(get())) {
            get().stopPlayback();
            return;
        }

        const playbackTimesteps = selectPlaybackTimesteps(get());
        if (!playbackTimesteps.length) return;

        const playbackGeneration = advancePlaybackGeneration();

        (async () => {
            let shouldMarkPreloadComplete = didPreload;
            let preloadAborted = false;

            if (!didPreload) {
                if (!trajectoryId) {
                    return;
                }

                const preloadAbortController = new AbortController();
                _preloadAbortController = preloadAbortController;
                set({
                    isPreloading: true,
                    preloadProgress: 0,
                    preloadedTimesteps: [],
                    preloadTotal: 0
                });

                try {
                    // The frames about to play, in the order they play, wrapping past the range's end.
                    await get().loadModels({
                        trajectoryId,
                        timesteps: resolvePlaybackSequence(playbackTimesteps, get().currentTimestep, MAX_PRELOAD_FRAMES),
                        onProgress: ({ loaded, total, timestep, failed }) => {
                            if (_runtime.generation !== playbackGeneration) {
                                return;
                            }

                            set((state) => ({
                                preloadProgress: loaded / total,
                                preloadTotal: total,
                                preloadedTimesteps: failed ? state.preloadedTimesteps : [...state.preloadedTimesteps, timestep]
                            }));
                        },
                        signal: preloadAbortController.signal
                    });
                    shouldMarkPreloadComplete = true;
                } catch (error) {
                    preloadAborted = isAbortError(error);
                    if (!preloadAborted) {
                        reportError(error, { fallbackTitle: 'Frame preloading failed' });
                    }
                }

                if (_preloadAbortController === preloadAbortController) {
                    _preloadAbortController = null;
                }

                if (_runtime.generation !== playbackGeneration) {
                    return;
                }

                set({
                    isPreloading: false,
                    didPreload: shouldMarkPreloadComplete,
                    preloadedTimesteps: [],
                    preloadTotal: 0
                });

                if (preloadAborted) {
                    return;
                }
            }

            if (_runtime.generation !== playbackGeneration) {
                return;
            }

            _runtime.lastFrameTime = 0;
            set({ isPlaying: true });

            const start = stepThroughTimesteps(selectPlaybackTimesteps(get()), get().currentTimestep, 0);
            if (start !== undefined) {
                updateCurrentTimestep(start, set, get);
            }
        })();
    },

    tick(now: number) {
        const state = get();
        if (!state.isPlaying) {
            return;
        }

        if (state.isModelLoading) {
            _runtime.lastFrameTime = 0;
            return;
        }

        if (_runtime.lastFrameTime === 0) {
            _runtime.lastFrameTime = now;
            return;
        }

        const elapsed = now - _runtime.lastFrameTime;
        const frameDelay = resolveFrameDelayMs(state.playSpeed, state.targetFps);
        if (!Number.isFinite(frameDelay) || frameDelay <= 0) {
            return;
        }

        const effectiveElapsed = Math.min(elapsed, MAX_CATCHUP_MS);
        const framesToAdvance = Math.floor(effectiveElapsed / frameDelay);
        if (framesToAdvance <= 0) {
            return;
        }

        _runtime.lastFrameTime += framesToAdvance * frameDelay;

        const playbackTimesteps = selectPlaybackTimesteps(state);
        if (!playbackTimesteps.length) {
            state.stopPlayback();
            return;
        }

        const index = state.currentTimestep === undefined ? -1 : playbackTimesteps.indexOf(state.currentTimestep);
        if (index === -1) {
            const entry = stepThroughTimesteps(playbackTimesteps, state.currentTimestep, 0);
            if (entry !== undefined) updateCurrentTimestep(entry, set, get);
            return;
        }

        const nextIndex = (index + framesToAdvance) % playbackTimesteps.length;
        updateCurrentTimestep(playbackTimesteps[nextIndex], set, get);
    },

    stepTimestep(delta: number) {
        const target = stepThroughTimesteps(selectPlaybackTimesteps(get()), get().currentTimestep, delta);
        if (target !== undefined) updateCurrentTimestep(target, set, get);
    },

    seekTimestep(position: 'first' | 'last') {
        const playbackTimesteps = selectPlaybackTimesteps(get());
        const target = position === 'first' ? playbackTimesteps[0] : playbackTimesteps[playbackTimesteps.length - 1];
        if (target !== undefined) updateCurrentTimestep(target, set, get);
    },

    setTimelineTimesteps(trajectoryTimesteps: number[], analysisTimesteps?: number[]) {
        const state = get();
        if (sameTimesteps(state.trajectoryTimesteps, trajectoryTimesteps)
            && sameTimesteps(state.analysisTimesteps, analysisTimesteps)) {
            return;
        }
        // A range end the trajectory no longer has falls back to the whole trajectory.
        const keeps = (end: number | undefined) => end !== undefined && trajectoryTimesteps.includes(end);
        set({
            trajectoryTimesteps,
            analysisTimesteps,
            rangeStart: keeps(state.rangeStart) ? state.rangeStart : undefined,
            rangeEnd: keeps(state.rangeEnd) ? state.rangeEnd : undefined
        });
    },

    setPlaySpeed(speed: number) {
        const clampedSpeed = Math.max(MIN_PLAY_SPEED, Math.min(MAX_PLAY_SPEED, speed));
        set({ playSpeed: clampedSpeed });
    },

    setTargetFps(fps: number) {
        if (!Number.isFinite(fps) || fps <= 0) {
            return;
        }

        set({ targetFps: fps });
    },

    // A frame picked outside the range releases the range, so the timeline always shows it.
    setCurrentTimestep(timestep: number) {
        const { rangeStart, rangeEnd } = get();
        if ((rangeStart !== undefined && timestep < rangeStart) || (rangeEnd !== undefined && timestep > rangeEnd)) {
            set({
                rangeStart: undefined,
                rangeEnd: undefined,
                didPreload: false
            });
        }
        updateCurrentTimestep(timestep, set, get);
    },

    // Range ends snap to the nearest timestep the trajectory has, so a typed or requested value
    // and the timeline always agree on the range.
    setRangeStart(value: number | undefined) {
        const { rangeStart, rangeEnd, trajectoryTimesteps } = get();
        let next = value === undefined ? undefined : nearestTimestep(trajectoryTimesteps, value) ?? value;
        if (next !== undefined && rangeEnd !== undefined) {
            next = Math.min(next, rangeEnd);
        }
        if (next === rangeStart) return;
        set({
            rangeStart: next,
            didPreload: false
        });
        keepCurrentTimestepInRange(set, get);
    },

    setRangeEnd(value: number | undefined) {
        const { rangeStart, rangeEnd, trajectoryTimesteps } = get();
        let next = value === undefined ? undefined : nearestTimestep(trajectoryTimesteps, value) ?? value;
        if (next !== undefined && rangeStart !== undefined) {
            next = Math.max(next, rangeStart);
        }
        if (next === rangeEnd) return;
        set({
            rangeEnd: next,
            didPreload: false
        });
        keepCurrentTimestepInRange(set, get);
    },

    resetPlayback(options) {
        cancelPreloading();
        advancePlaybackGeneration();
        _runtime = createInitialRuntime();
        // The timesteps belong to the trajectory, not to a playback session, so they stay.
        const { trajectoryTimesteps, analysisTimesteps, currentTimestep } = get();
        const initial = createInitialState();
        if (options?.preserveTimestep) {
            initial.currentTimestep = currentTimestep;
        }
        set({
            ...initial,
            trajectoryTimesteps,
            analysisTimesteps
        });
    }
});
