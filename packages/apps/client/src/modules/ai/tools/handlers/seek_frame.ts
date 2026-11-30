import { useEditorStore } from '@/modules/canvas/store/editor';
import type { ClientToolHandler, ClientToolResult } from '@/modules/ai/contracts/tools';
import type { SeekFrameInput } from '@volt/contracts/modules/ai/ai-tools';

const closestTimestep = (timesteps: number[], frame: number): number => {
    return timesteps.reduce((closest, timestep) => {
        return Math.abs(timestep - frame) < Math.abs(closest - frame) ? timestep : closest;
    }, timesteps[0]);
};

const seekFrame: ClientToolHandler<SeekFrameInput> = {
    name: 'seek_frame',
    needsViewer: true,

    run(input, ctx): ClientToolResult {
        const { timesteps, currentTimestep } = ctx.getCanvasBridge();

        if (timesteps.length === 0) {
            return {
                ok: false,
                summary: 'Cannot seek — no trajectory frames are loaded.',
                reason: 'no_trajectory',
                hint: 'Open a trajectory with timesteps in the viewer first.'
            };
        }

        const { frame } = input;
        if (frame === undefined && !input.position) {
            return {
                ok: false,
                summary: 'No frame target was given.',
                reason: 'invalid_target',
                hint: 'Provide `frame` (a timestep value) or `position` (first/last/next/previous).'
            };
        }

        ctx.markViewerActing();
        const store = useEditorStore.getState();
        // A named frame is picked outright, as a click on the timeline; first, last, next and
        // previous step through the frames playback goes through, as the transport buttons do.
        if (frame !== undefined) {
            store.setCurrentTimestep(timesteps.includes(frame) ? frame : closestTimestep(timesteps, frame));
        } else if (input.position === 'first' || input.position === 'last') {
            store.seekTimestep(input.position);
        } else {
            store.stepTimestep(input.position === 'next' ? 1 : -1);
        }
        const target = useEditorStore.getState().currentTimestep ?? currentTimestep;
        if (target === undefined) {
            return {
                ok: false,
                summary: 'There is no frame to move to.',
                reason: 'invalid_target',
                hint: 'Clear the playback range or pick a frame by its timestep.'
            };
        }

        return {
            ok: true,
            summary: `Jumped to frame ${target}.`,
            data: {
                timestep: target,
                index: timesteps.indexOf(target),
                totalFrames: timesteps.length
            }
        };
    }
};

export default seekFrame;
