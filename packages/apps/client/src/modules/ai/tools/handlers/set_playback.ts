import { useEditorStore } from '@/modules/canvas/store/editor';
import type { ClientToolHandler, ClientToolResult } from '@/modules/ai/contracts/tools';
import type { SetPlaybackInput } from '@volt/contracts/modules/ai/ai-tools';

const setPlayback: ClientToolHandler<SetPlaybackInput> = {
    name: 'set_playback',
    needsViewer: true,

    run(input, ctx): ClientToolResult {
        const store = useEditorStore.getState();
        const applied: Record<string, number> = {};

        if (input.speed !== undefined) {
            store.setPlaySpeed(input.speed);
            applied.speed = input.speed;
        }

        if (input.targetFps !== undefined && input.targetFps > 0) {
            store.setTargetFps(input.targetFps);
            applied.targetFps = input.targetFps;
        }

        // Range ends snap to timesteps the trajectory has; report where they landed.
        if (input.rangeStart !== undefined) {
            store.setRangeStart(input.rangeStart);
            const { rangeStart } = useEditorStore.getState();
            if (rangeStart !== undefined) applied.rangeStart = rangeStart;
        }

        if (input.rangeEnd !== undefined) {
            store.setRangeEnd(input.rangeEnd);
            const { rangeEnd } = useEditorStore.getState();
            if (rangeEnd !== undefined) applied.rangeEnd = rangeEnd;
        }

        const parts = Object.entries(applied).map(([key, value]) => `${key}=${value}`);

        if (parts.length === 0) {
            return {
                ok: false,
                summary: 'No playback settings were provided.',
                reason: 'no_settings',
                hint: 'Provide at least one of: speed, targetFps, rangeStart, rangeEnd.'
            };
        }

        ctx.markViewerActing();

        return {
            ok: true,
            summary: `Updated playback settings (${parts.join(', ')}).`,
            data: applied
        };
    }
};

export default setPlayback;
