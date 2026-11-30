import { createService, download, serviceRoutes } from '@/app/core/http/utils/create-service';
import { mapRawListingResponse, mapRawSubListingResponse } from './listing-response';
import { pluginRoutes } from '@volt/contracts/modules/plugin/routes';

import type { PaginatedResponse } from '@voltstack/voltclient';
import type { ListingRowData, PluginListingMeta } from '@volt/contracts/modules/plugin/listing';
import type { RawListingResponse, RawSubListingResponse } from './listing-response';
import type { SubListingColumn } from '@volt/contracts/modules/plugin/listing';

export type ExportType = 'json' | 'csv';

export const DEFAULT_LISTING_EXPORT_FORMAT: ExportType = 'json';

export interface ExportListingByAnalysisInput {
    analysisId: string;
}

export interface ExportPluginListingInput {
    pluginId: string;
    exposureId?: string;
    trajectoryId?: string;
    analysisId?: string;
    exposureName?: string;
    format?: ExportType;
}

export interface GetPluginListingInput {
    pluginId: string;
    exposureName?: string;
    exposureId?: string;
    trajectoryId?: string;
    analysisId?: string;
    page?: number;
    limit?: number;
}

export interface GetPluginListingResponse extends PaginatedResponse<ListingRowData> {
    _meta?: PluginListingMeta;
}

export interface GetSubListingInput {
    analysisId: string;
    exposureId: string;
    timestep: number;
    subListingName: string;
    page?: number;
    limit?: number;
}

export interface GetSubListingResponse {
    subListingName: string;
    columns: SubListingColumn[];
    rows: Record<string, unknown>[];
    total: number;
    page: number;
    totalPages: number;
    limit: number;
}

const routes = serviceRoutes('/teams', { rbac: true });

const endpoints = {
    getListing: routes.route<GetPluginListingInput, GetPluginListingResponse, RawListingResponse>(pluginRoutes.getPluginListingDocuments, {
        unwrap: 'raw',
        omit: ['pluginId'],
        map: mapRawListingResponse
    }),
    getSubListing: routes.route<GetSubListingInput, GetSubListingResponse, RawSubListingResponse>(pluginRoutes.getSubListing, {
        unwrap: 'raw',
        map: mapRawSubListingResponse
    }),
    exportListing: download<ExportPluginListingInput>('GET',
        routes.path(pluginRoutes.exportPluginListingDocuments),
        {
            query: ({ trajectoryId, analysisId, exposureId, exposureName, format }) => ({
                ...(trajectoryId ? { trajectoryId } : {}),
                ...(analysisId ? { analysisId } : {}),
                ...(exposureId ? { exposureId } : {}),
                ...(exposureName ? { exposureName } : {}),
                format: format ?? DEFAULT_LISTING_EXPORT_FORMAT
            })
        }
    ),
    exportListingByAnalysis: download<ExportListingByAnalysisInput>('GET',
        routes.path(pluginRoutes.exportListingRowsByAnalysisId)
    )
};

export default createService({
    clients: {
        default: {
            basePath: '/teams',
            useRBAC: true
        }
    }
}, endpoints);
