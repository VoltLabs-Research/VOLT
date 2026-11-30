import { useCanvasAccessMode, useCanvasAccessStore } from '@/modules/canvas/api/access/use-canvas-access-store';
import { pluginRoutes } from '@volt/contracts/modules/plugin/routes';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import useMetaPages from './use-meta-pages';

export interface PluginListingParams {
    pluginId: string;
    exposureName?: string;
    exposureId?: string;
    trajectoryId?: string;
    analysisId?: string;
}

export interface SubListingParams {
    analysisId: string;
    exposureId: string;
    timestep: number;
    subListingName: string;
}

interface PagesOptions {
    limit: number;
    enabled?: boolean;
}

// The listings and sub-listings read inside the canvas take its public route when it was opened
// from a link; the dashboard's plugin pages always read the team's.

/** A plugin exposure's listing rows, with its columns and sub-listings in the first page's meta. */
export const usePluginListingPages = (
    { pluginId, exposureName, exposureId, trajectoryId: givenTrajectoryId, analysisId }: PluginListingParams,
    { limit, enabled = true }: PagesOptions
) => {
    const isPublic = useCanvasAccessMode() === 'public';
    const canvasTrajectoryId = useCanvasAccessStore((state) => state.trajectoryId);
    const trajectoryId = givenTrajectoryId ?? canvasTrajectoryId;
    const query = { exposureName, exposureId, analysisId };

    const team = useMetaPages(
        pluginRoutes.getPluginListingDocuments,
        enabled && !isPublic && pluginId && { path: { pluginId }, query: { ...query, trajectoryId } },
        { limit }
    );
    const shared = useMetaPages(
        trajectoryRoutes.canvasPluginListing,
        enabled && isPublic && pluginId && trajectoryId && { path: { trajectoryId, pluginId }, query },
        { limit }
    );
    return isPublic ? shared : team;
};

/** The rows of one sub-listing of an analysis's exposure at a frame, with its columns in the meta. */
export const useSubListingPages = (
    { analysisId, exposureId, timestep, subListingName }: SubListingParams,
    { limit, enabled = true }: PagesOptions
) => {
    const isPublic = useCanvasAccessMode() === 'public';
    const trajectoryId = useCanvasAccessStore((state) => state.trajectoryId);
    const reads = enabled && Boolean(analysisId && exposureId && subListingName) && Number.isFinite(timestep);
    const path = { analysisId, exposureId, timestep, subListingName };

    const team = useMetaPages(pluginRoutes.getSubListing, reads && !isPublic && { path }, { limit });
    const shared = useMetaPages(
        trajectoryRoutes.canvasSubListing,
        reads && isPublic && trajectoryId && { path: { ...path, trajectoryId } },
        { limit }
    );
    return isPublic ? shared : team;
};
