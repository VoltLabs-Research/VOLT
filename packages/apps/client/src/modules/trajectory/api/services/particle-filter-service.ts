import { call } from '@pollium/readable-react/http/call';
import { ParticleFilterCombinator } from '@volt/contracts/modules/trajectory/http';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';


interface ParticleFilterCondition {
    kind?: 'property';
    property: string;
    operator: '==' | '!=' | '>' | '>=' | '<' | '<=';
    value: number | string;
    exposureId?: string;
}

export interface GetFilterPropertiesInput {
    trajectoryId: string;
    analysisId?: string;
    timestep: number;
}

export interface FilterPropertiesData {
    dump: string[];
    perAtom: Record<string, string[]>;
    perAtomTypes?: Record<string, Record<string, 'number' | 'string'>>;
    exposureNames: Record<string, string>;
}

export interface GetUniqueValuesInput {
    trajectoryId: string;
    analysisId?: string;
    timestep: number;
    property: string;
    exposureId?: string;
    maxValues?: number;
}

export interface GetUniqueValuesResponse {
    values: Array<number | string>;
}

export interface PreviewFilterInput {
    trajectoryId: string;
    analysisId?: string;
    timestep: number;
    property?: string;
    operator?: '==' | '!=' | '>' | '>=' | '<' | '<=';
    value?: number | string;
    exposureId?: string;
    combinator?: ParticleFilterCombinator;
    conditions?: ParticleFilterCondition[];
}

export interface PreviewFilterResponse {
    matchCount: number;
    totalAtoms: number;
}

export const buildPreviewQuery = (input: PreviewFilterInput) => {
    if (input.conditions && input.conditions.length > 0) {
        return {
            timestep: input.timestep,
            analysisId: input.analysisId,
            combinator: input.combinator,
            conditions: JSON.stringify(input.conditions)
        };
    }

    return {
        timestep: input.timestep,
        analysisId: input.analysisId,
        property: input.property,
        operator: input.operator,
        value: input.value,
        ...(input.exposureId ? { exposureId: input.exposureId } : {})
    };
};

// The particle filter reads the canvas works from, behind its data access.
const particleFilterService = {
    getProperties: ({ trajectoryId, timestep, analysisId }: GetFilterPropertiesInput): Promise<FilterPropertiesData> => (
        call(trajectoryRoutes.particleFilterProperties, {
            path: { trajectoryId },
            query: { timestep, ...(analysisId ? { analysisId } : {}) }
        })
    ),
    preview: (input: PreviewFilterInput): Promise<PreviewFilterResponse> => (
        call(trajectoryRoutes.particleFilterPreview, {
            path: { trajectoryId: input.trajectoryId },
            query: buildPreviewQuery(input)
        })
    ),
    getUniqueValues: ({ trajectoryId, ...query }: GetUniqueValuesInput): Promise<GetUniqueValuesResponse> => (
        call(trajectoryRoutes.particleFilterUniqueValues, { path: { trajectoryId }, query })
    )
};

export default particleFilterService;
