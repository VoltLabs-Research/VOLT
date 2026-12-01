import useCanvasRoute from '@/modules/trajectory/hooks/canvas-access/use-canvas-route';
import { particleFilterCopy } from '@/modules/trajectory/i18n/errors';
import { isAccessDeniedError, resolveErrorTitle } from '@/shared/errors/core/report-error';
import { useQuery } from '@pollium/readable-react/query/useQuery';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import type { ParticleFilterPropertiesResponse as FilterPropertiesData } from '@volt/contracts/modules/trajectory/domain';

interface UseFramePropertiesParams {
    trajectoryId?: string;
    analysisId?: string;
    timestep?: number;
}

interface UseFramePropertiesResult {
    properties: FilterPropertiesData;
    isLoading: boolean;
    error: string | null;
}

const INITIAL_PROPERTIES: FilterPropertiesData = {
    dump: [],
    perAtom: {},
    perAtomTypes: {},
    exposureNames: {}
};

export default function useFrameProperties(params: UseFramePropertiesParams): UseFramePropertiesResult {
    const { trajectoryId, analysisId, timestep } = params;
    const endpoint = useCanvasRoute(trajectoryRoutes.particleFilterProperties, trajectoryRoutes.canvasParticleFilterProperties);

    const enabled = Boolean(trajectoryId) && timestep !== undefined;
    const query = useQuery(
        endpoint,
        enabled && trajectoryId && timestep !== undefined
            ? { path: { trajectoryId }, query: { timestep, ...(analysisId ? { analysisId } : {}) } }
            : null,
        { retry: 2 }
    );

    const { error } = query;
    return {
        properties: query.data ?? INITIAL_PROPERTIES,
        isLoading: enabled && query.data === null && error === undefined,
        error: error && !isAccessDeniedError(error) ? resolveErrorTitle(error, 'Failed to fetch properties', particleFilterCopy) : null
    };
}
