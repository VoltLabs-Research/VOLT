import { useLocalGlbStore } from '@/modules/canvas/store/use-local-glb-store';
import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

const isGlb = (file: File): boolean => file.name.toLowerCase().endsWith('.glb') || file.type === 'model/gltf-binary';

// A GLB among the files a user hands the uploader is a model to look at, not a trajectory: it opens
// in the local viewer, whether it was dropped or picked. Answers whether one was found.
export default function useLocalGlbHandoff(): (files: File[]) => boolean {
    const navigate = useNavigate();
    const setLocalGlbFile = useLocalGlbStore((s) => s.setLocalGlbFile);

    return useCallback((files: File[]) => {
        const glb = files.find(isGlb);
        if (!glb) return false;

        setLocalGlbFile(glb);
        navigate('/canvas/glb');
        return true;
    }, [navigate, setLocalGlbFile]);
}
