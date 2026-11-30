import { useEditorStore } from '@/modules/canvas/store/editor';
import { selectIsPlaybackActive } from '@/modules/canvas/store/editor/playback-slice';
import type { ClientToolHandler, ClientToolResult } from '@/modules/ai/contracts/tools';
import type { ControlPlaybackInput } from '@volt/contracts/modules/ai/ai-tools';

const controlPlayback: ClientToolHandler<ControlPlaybackInput> = {
    name: 'control_playback',
    needsViewer: true,

    run(input, ctx): ClientToolResult {
        const { action } = input;
        const store = useEditorStore.getState();

        if (action === 'play') {
            if (selectIsPlaybackActive(store)) {
                return {
                    ok: true,
                    summary: 'Playback is already running.',
                    data: {
                        action,
                        isPlaying: true
                    }
                };
            }

            const { trajectoryId, timesteps } = ctx.getCanvasBridge();
            // Play caches the frames first, so it is running once that starts.
            if (!trajectoryId || timesteps.length === 0) {
                return {
                    ok: false,
                    summary: 'Cannot start playback — no trajectory frames are loaded.',
                    reason: 'no_trajectory',
                    hint: 'Open a trajectory with timesteps in the viewer first.'
                };
            }

            ctx.markViewerActing();
            store.togglePlay({ trajectoryId });
            const started = selectIsPlaybackActive(useEditorStore.getState());
            return started
                ? {
                    ok: true,
                    summary: 'Started trajectory playback.',
                    data: {
                        action,
                        isPlaying: true
                    }
                }
                : {
                    ok: false,
                    summary: 'There are no frames to play in the current range.',
                    reason: 'no_frames',
                    hint: 'Widen the playback range or choose another analysis.'
                };
        }

        ctx.markViewerActing();
        store.stopPlayback();
        return {
            ok: true,
            summary: action === 'pause' ? 'Paused trajectory playback.' : 'Stopped trajectory playback.',
            data: {
                action,
                isPlaying: false
            }
        };
    }
};

export default controlPlayback;
