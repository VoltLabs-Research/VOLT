import { base64ToBlob } from '@/shared/utils/file';
import { useQuery } from '@pollium/readable-react/query/useQuery';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import { useEffect, useMemo, useRef, useState } from 'react';

interface UseTrajectoryPreviewParams {
    trajectoryId: string;
    isRasterReady?: boolean;
    allowPersistedPreviewFallback?: boolean;
    accessMode?: 'rbac' | 'public';
}

interface UseTrajectoryPreviewResult {
    previewBlobUrl: string | null;
}

export default function useTrajectoryPreview(params: UseTrajectoryPreviewParams): UseTrajectoryPreviewResult {
    const {
        trajectoryId,
        isRasterReady = false,
        allowPersistedPreviewFallback = false,
        accessMode = 'rbac'
    } = params;
    const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
    const previewBlobUrlRef = useRef<string | null>(null);
    const hasPreviewReadinessSignal = isRasterReady || allowPersistedPreviewFallback;
    const isPreviewQueryEnabled = hasPreviewReadinessSignal && Boolean(trajectoryId);

    // The preview is a data url; its ETag lets the browser answer it again without a new render.
    const previewQuery = useQuery(
        accessMode === 'public' ? trajectoryRoutes.canvasPreview : trajectoryRoutes.getPreview,
        isPreviewQueryEnabled ? { path: { trajectoryId } } : null
    );
    const previewDataUrl = previewQuery.data;
    const previewBlob = useMemo(() => previewDataUrl ? base64ToBlob(previewDataUrl) : null, [previewDataUrl]);

    useEffect(() => {
        if (!previewBlob) {
            if (previewBlobUrlRef.current) {
                URL.revokeObjectURL(previewBlobUrlRef.current);
                previewBlobUrlRef.current = null;
            }

            setPreviewBlobUrl(null);
            return;
        }

        const objectUrl = URL.createObjectURL(previewBlob);
        const previousUrl = previewBlobUrlRef.current;

        previewBlobUrlRef.current = objectUrl;
        setPreviewBlobUrl(objectUrl);

        if (previousUrl) {
            URL.revokeObjectURL(previousUrl);
        }
    }, [previewBlob]);

    useEffect(() => {
        return () => {
            if (previewBlobUrlRef.current) {
                URL.revokeObjectURL(previewBlobUrlRef.current);
                previewBlobUrlRef.current = null;
            }
        };
    }, []);

    return { previewBlobUrl };
}
