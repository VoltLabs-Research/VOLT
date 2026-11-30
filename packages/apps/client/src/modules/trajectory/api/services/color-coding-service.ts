import { call } from '@pollium/readable-react/http/call';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';

interface ColorCodingPayload {
    property: string;
    startValue: number;
    endValue: number;
    gradient: string;
    exposureId?: string;
}

interface ApplyColorCodingInput {
    trajectoryId: string;
    analysisId?: string;
    timestep: number;
    payload: ColorCodingPayload;
}

export interface GetColorCodingPropertiesInput {
    trajectoryId: string;
    analysisId?: string;
    timestep: number;
}

export interface ColorCodingProperties {
    base: string[];
    modifiers: Record<string, string[]>;
    modifierTypes?: Record<string, Record<string, 'number' | 'string'>>;
}

export interface GetColorCodingStatsInput {
    trajectoryId: string;
    analysisId?: string;
    timestep: number;
    property: string;
    type: string;
    exposureId?: string;
}

export interface ColorCodingStats {
    min: number;
    max: number;
}

// The color coding reads the canvas works from, behind its data access, and the model it makes.
const colorCodingService = {
    getProperties: ({ trajectoryId, timestep, analysisId }: GetColorCodingPropertiesInput): Promise<ColorCodingProperties> => (
        call(trajectoryRoutes.colorCodingProperties, {
            path: { trajectoryId },
            query: { timestep, ...(analysisId ? { analysisId } : {}) }
        })
    ),
    getStats: ({ trajectoryId, ...query }: GetColorCodingStatsInput): Promise<ColorCodingStats> => (
        call(trajectoryRoutes.colorCodingStats, { path: { trajectoryId }, query })
    ),
    apply: ({ trajectoryId, timestep, payload, analysisId }: ApplyColorCodingInput): Promise<void> => (
        call(trajectoryRoutes.colorCodingCreate, {
            path: { trajectoryId },
            body: {
                ...payload,
                timestep: String(timestep),
                ...(analysisId ? { analysisId } : {})
            },
            timeoutMs: 0
        })
    )
};

export default colorCodingService;
