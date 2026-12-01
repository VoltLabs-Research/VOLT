import type { DndContextProps } from '@dnd-kit/core';

// dnd-kit puts its screen-reader nodes (fixed, clipped) inside the dragging area by default. Under a
// scroller with a mask-image, Chromium 130, the one Electron ships, then paints the whole masked
// layer black; on the body they are out of that layer.
export const DRAG_ACCESSIBILITY: DndContextProps['accessibility'] = { container: document.body };
