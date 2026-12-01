import useCanvasRoute from '@/modules/trajectory/hooks/canvas-access/use-canvas-route';
import { useQuery } from '@pollium/readable-react/query/useQuery';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';

interface UseAnalysisAtomPropertiesAvailabilityParams {
    trajectoryId?: string;
    analysisId?: string;
    timestep?: number;
}

interface UseAnalysisAtomPropertiesAvailabilityResult {
    hasAtomProperties: boolean;
    error: Error | null;
}

const useAnalysisAtomPropertiesAvailability = ({
    trajectoryId,
    analysisId,
    timestep
}: UseAnalysisAtomPropertiesAvailabilityParams): UseAnalysisAtomPropertiesAvailabilityResult => {
    const endpoint = useCanvasRoute(trajectoryRoutes.colorCodingProperties, trajectoryRoutes.canvasColorCodingProperties);
    const isEnabled = Boolean(trajectoryId && analysisId && analysisId !== 'default' && timestep !== undefined);

    const atomPropertiesQuery = useQuery(
        endpoint,
        isEnabled && trajectoryId && timestep !== undefined
            ? { path: { trajectoryId }, query: { timestep, analysisId } }
            : null
    );

    const atomPropertiesByExposureId = atomPropertiesQuery.data?.modifiers ?? {};
    const hasAtomProperties = Object.values(atomPropertiesByExposureId).some((properties) => properties.length > 0);

    return {
        hasAtomProperties,
        error: atomPropertiesQuery.error ?? null
    };
};

export default useAnalysisAtomPropertiesAvailability;
