import {
    invalidateSceneArtifacts,
    useSceneArtifacts as useSceneArtifactList
} from '@/modules/trajectory/hooks/scene-artifacts/queries';
import { toSceneObjectFromArtifact } from '@/modules/canvas/utils/scene-identity';
import { useEffect, useMemo } from 'react';

import type { RenderableSceneExposure, SceneArtifact } from '@volt/contracts/modules/trajectory/domain';

interface UseSceneArtifactsOptions {
    trajectoryId?: string;
}

const isSceneArtifact = (
    item: SceneArtifact | RenderableSceneExposure
): item is SceneArtifact => 'sourceType' in item;

const isSupportedParticleFilterArtifact = (artifact: SceneArtifact): boolean => {
    return toSceneObjectFromArtifact(artifact)?.source === 'particle-filter';
};

const useSceneArtifacts = ({ trajectoryId }: UseSceneArtifactsOptions) => {
    const colorCodingQuery = useSceneArtifactList(trajectoryId && {
        trajectoryId,
        sourceType: 'color-coding',
        limit: 200
    });

    const particleFilterQuery = useSceneArtifactList(trajectoryId && {
        trajectoryId,
        sourceType: 'particle-filter',
        limit: 200
    });

    const colorCodingArtifacts = useMemo(() => {
        if (!colorCodingQuery.data) return [];
        return colorCodingQuery.data.items.filter(isSceneArtifact);
    }, [colorCodingQuery.data]);

    const particleFilterArtifacts = useMemo(() => {
        if (!particleFilterQuery.data) return [];
        return particleFilterQuery.data.items
            .filter(isSceneArtifact)
            .filter(isSupportedParticleFilterArtifact);
    }, [particleFilterQuery.data]);

    const isLoading = (colorCodingQuery.loading && colorCodingQuery.data === null)
        || (particleFilterQuery.loading && particleFilterQuery.data === null);

    useEffect(() => {
        const onArtifactsChanged = (event: Event) => {
            const customEvent = event as CustomEvent<{ trajectoryId?: string }>;
            if (customEvent.detail?.trajectoryId && customEvent.detail.trajectoryId !== trajectoryId) return;
            void invalidateSceneArtifacts();
        };

        window.addEventListener('canvas:scene-artifacts:changed', onArtifactsChanged);
        return () => {
            window.removeEventListener('canvas:scene-artifacts:changed', onArtifactsChanged);
        };
    }, [trajectoryId]);

    return {
        isLoading,
        colorCodingArtifacts,
        particleFilterArtifacts
    };
};

export default useSceneArtifacts;
