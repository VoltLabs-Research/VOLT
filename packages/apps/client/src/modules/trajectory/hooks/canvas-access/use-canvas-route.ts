import { useCanvasAccessMode } from '@/modules/canvas/api/access/use-canvas-access-store';

// A canvas opened from a public link reads the public twin of each trajectory route.
const useCanvasRoute = <T,>(team: T, publicRoute: T): T => {
    return useCanvasAccessMode() === 'public' ? publicRoute : team;
};

export default useCanvasRoute;
