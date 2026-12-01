import { create } from 'zustand';
import { DEFAULT_CANVAS_ACCESS_STATE, type CanvasAccessState } from '@/modules/canvas/contracts/data-access';

interface CanvasAccessStoreActions {
    setAccess: (state: Partial<CanvasAccessState>) => void;
    reset: () => void;
}

type CanvasAccessStore = CanvasAccessState & CanvasAccessStoreActions;

export const useCanvasAccessStore = create<CanvasAccessStore>((set) => ({
    ...DEFAULT_CANVAS_ACCESS_STATE,
    setAccess: (next) => set(next),
    reset: () => set({ ...DEFAULT_CANVAS_ACCESS_STATE })
}));

export const useCanvasAccessMode = () => useCanvasAccessStore((state) => state.mode);
export const useCanvasCanCollaborate = () => useCanvasAccessStore((state) => state.canCollaborate);

// The route a canvas reads outside React: the public twin when the canvas was opened from a public link.
export const canvasRoute = <T,>(team: T, publicRoute: T): T => {
    return useCanvasAccessStore.getState().mode === 'public' ? publicRoute : team;
};
