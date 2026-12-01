import { useCommandPaletteStore } from '@/modules/canvas/store/use-command-palette-store';
import type { ClientToolHandler, ClientToolResult } from '@/modules/ai/contracts/tools';
import type { OpenCommandPaletteInput } from '@volt/contracts/modules/ai/ai-tools';

const openCommandPalette: ClientToolHandler<OpenCommandPaletteInput> = {
    name: 'open_command_palette',
    // The palette lives in the 3D viewer; anywhere else opening it changed nothing on screen.
    needsViewer: true,

    run(input): ClientToolResult {
        const { action } = input;
        const palette = useCommandPaletteStore.getState();

        if (action === 'open') {
            palette.open();
        } else if (action === 'close') {
            palette.close();
        } else {
            palette.toggle();
        }

        const { isOpen } = useCommandPaletteStore.getState();

        return {
            ok: true,
            summary: `Command palette ${isOpen ? 'opened' : 'closed'}.`,
            data: {
                action,
                isOpen
            }
        };
    }
};

export default openCommandPalette;
