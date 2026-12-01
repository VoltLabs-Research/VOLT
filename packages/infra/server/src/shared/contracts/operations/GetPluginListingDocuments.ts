
import type { ExportType } from '@shared/persistence/persistence';
import type { Paginated } from '@pollium/readable/http/responses';
import type { ListingRowData } from '@volt/contracts/modules/plugin/listing';

export interface GetPluginListingDocumentsInput {
    pluginId: string;
    exposureName?: string;
    exposureId?: string;
    teamId: string;
    trajectoryId?: string;
    analysisId?: string;
}

export interface ExportPluginListingDocumentsInput {
    pluginId: string;
    exposureId?: string;
    teamId: string;
    trajectoryId?: string;
    analysisId?: string;
    exposureName?: string;
    format?: ExportType;
}

export interface ColumnDef {
    key?: string;
    label: string;
    title?: string;
    sortable: boolean;
    width?: number;
}

export interface PluginListingDocumentsMeta {
    pluginId: string;
    exposureName: string;
    exposureId: string;
    columns: ColumnDef[];
    subListingNames: string[];
}

export type GetPluginListingDocumentsOutput = Paginated<ListingRowData, PluginListingDocumentsMeta>;
