import { useEnsurePluginCatalogLoaded } from '@/modules/plugin/hooks/plugin/use-plugin-catalog';
import usePluginSelectors from '@/modules/plugin/hooks/plugin/use-plugin-selectors';
import useCanvasTrajectoryAnalyses from '@/modules/canvas/hooks/use-canvas-trajectory-analyses';
import { useCanvasAccessMode } from '@/modules/canvas/api/access/use-canvas-access-store';
import { resolveAnalysisPluginId } from '@/modules/analysis/utils/resolve-plugin-id';
import { getListingRelevantExposures } from '@/modules/plugin/utils/listing/listing-exposures';
import { useSceneArtifacts } from '@/modules/trajectory/hooks/scene-artifacts/queries';
import { useQuery } from '@pollium/readable-react/query/useQuery';
import { pluginRoutes } from '@volt/contracts/modules/plugin/routes';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import useAnalysisAtomPropertiesAvailability from '@/modules/trajectory/hooks/trajectory/use-analysis-atom-properties-availability';
import { useEditorStore } from '@/modules/canvas/store/editor';
import { ErrorSurface } from '@/shared/contracts/errors';
import { isAccessDeniedError, reportError } from '@/shared/errors/core/report-error';
import { useEffect, useMemo } from 'react';

import type { RenderableSceneExposure } from '@volt/contracts/modules/trajectory/domain';
import type { Trajectory } from '@volt/contracts/modules/trajectory/domain';

const PLUGIN_STALE_MS = 5 * 60 * 1000;

interface FallbackListingExposure {
    exposureId: string;
    name: string;
}

interface UseCanvasTimelineTabsParams {
    trajectory: Trajectory | null | undefined;
    analysisId?: string;
}

const useCanvasTimelineTabs = ({ trajectory, analysisId }: UseCanvasTimelineTabsParams) => {
    const { pluginsById } = usePluginSelectors();
    const currentTimestep = useEditorStore((state) => state.currentTimestep);
    const firstTimestep = useEditorStore((state) => state.trajectoryTimesteps[0]);

    const trajectoryId = trajectory?._id;
    const fallbackTimestep = firstTimestep;
    const atomPropertiesTimestep = currentTimestep ?? fallbackTimestep;
    const { analyses } = useCanvasTrajectoryAnalyses(trajectoryId, { enabled: Boolean(analysisId) });

    const selectedAnalysis = useMemo(() => {
        return analysisId ? analyses.find((analysis) => analysis._id === analysisId) : undefined;
    }, [analyses, analysisId]);
    const pluginId = selectedAnalysis ? resolveAnalysisPluginId(selectedAnalysis) : undefined;

    // A plugin outside the team's catalog, a public trajectory's say, is read by id.
    const isPublic = useCanvasAccessMode() === 'public';
    const catalogPlugin = pluginId ? pluginsById[pluginId] : undefined;
    const readsPlugin = Boolean(pluginId) && !catalogPlugin;
    const teamPluginQuery = useQuery(
        pluginRoutes.get,
        readsPlugin && !isPublic && { path: { pluginId } },
        { staleMs: PLUGIN_STALE_MS }
    );
    const publicPluginQuery = useQuery(
        trajectoryRoutes.canvasPlugin,
        readsPlugin && isPublic && trajectoryId && { path: { trajectoryId, pluginId } },
        { staleMs: PLUGIN_STALE_MS }
    );
    const pluginQuery = isPublic ? publicPluginQuery : teamPluginQuery;
    const plugin = catalogPlugin ?? pluginQuery.data ?? undefined;

    const pluginListingExposures = useMemo(() => {
        return getListingRelevantExposures(plugin?.exposures);
    }, [plugin?.exposures]);

    const shouldUseSceneExposureFallback = !pluginId || !plugin || pluginListingExposures.length === 0;

    const sceneArtifactsQueryResult = useSceneArtifacts(Boolean(trajectoryId && analysisId && shouldUseSceneExposureFallback) && {
        trajectoryId: trajectoryId ?? '',
        analysisId,
        sourceType: 'plugin-exposure',
        projection: 'renderable-exposures',
        limit: 1000
    });

    useEffect(() => {
        if (!sceneArtifactsQueryResult.error) return;
        if (isAccessDeniedError(sceneArtifactsQueryResult.error)) {
            reportError(sceneArtifactsQueryResult.error, {
                surface: ErrorSurface.Toast,
                fallbackTitle: 'You do not have permission to perform this action.'
            });
        }
    }, [sceneArtifactsQueryResult.error]);

    const sceneExposureFallback = useMemo(() => {
        return (sceneArtifactsQueryResult.data?.items ?? []) as RenderableSceneExposure[];
    }, [sceneArtifactsQueryResult.data]);

    useEnsurePluginCatalogLoaded(Boolean(pluginId || sceneExposureFallback.length));

    useEffect(() => {
        if (!pluginQuery.error) return;
        if (isAccessDeniedError(pluginQuery.error)) {
            reportError(pluginQuery.error, {
                surface: ErrorSurface.Toast,
                fallbackTitle: 'You do not have permission to perform this action.'
            });
        }
    }, [pluginQuery.error]);

    const fallbackListingExposures = useMemo(() => {
        const uniqueById = new Map<string, FallbackListingExposure>();

        for (const exposure of sceneExposureFallback) {
            if (!exposure?.exposureId || !exposure?.name) continue;
            if (!uniqueById.has(exposure.exposureId)) {
                uniqueById.set(exposure.exposureId, {
                    exposureId: exposure.exposureId,
                    name: exposure.name
                });
            }
        }

        return Array.from(uniqueById.values());
    }, [sceneExposureFallback]);

    const resolvedPluginId = useMemo(() => {
        if (pluginId) return pluginId;
        return sceneExposureFallback[0]?.pluginId;
    }, [pluginId, sceneExposureFallback]);

    const listingExposures = pluginListingExposures.length > 0
        ? pluginListingExposures
        : fallbackListingExposures;

    const atomPropertiesAvailability = useAnalysisAtomPropertiesAvailability({
        trajectoryId,
        analysisId,
        timestep: atomPropertiesTimestep
    });

    useEffect(() => {
        if (!atomPropertiesAvailability.error) return;
        if (isAccessDeniedError(atomPropertiesAvailability.error)) {
            reportError(atomPropertiesAvailability.error, {
                surface: ErrorSurface.Toast,
                fallbackTitle: 'You do not have permission to perform this action.'
            });
        }
    }, [atomPropertiesAvailability.error]);

    return {
        pluginId: resolvedPluginId,
        pluginDisplayName: selectedAnalysis?.pluginDisplayName,
        isPluginReady: Boolean(plugin ?? resolvedPluginId),
        listingExposures
    };
};

export default useCanvasTimelineTabs;
