import type { Paginated } from '@pollium/readable/http/responses';
import type {
    GetAnalysisListingExportOptionsResponse,
    ListingRowByAnalysisData
} from '@volt/contracts/modules/plugin/listing';


export type GetAnalysisListingExportOptionsOutput = GetAnalysisListingExportOptionsResponse;

export interface GetListingRowsByAnalysisIdInput {
    analysisId: string;
    teamId: string;
}

export type GetListingRowsByAnalysisIdOutput = Paginated<ListingRowByAnalysisData>;

export interface ExportListingRowsByAnalysisIdInput {
    analysisId: string;
    teamId: string;
}

export interface AnalysisListingExportData {
    listingId: string;
    listingName: string;
    rows: Record<string, unknown>[];
    columns: string[];
}

export interface AnalysisSubListingExportData {
    exposureId: string;
    exposureName: string;
    subListingName: string;
    timestep: number;
    rows: Record<string, unknown>[];
    columns: string[];
}

export interface ExportListingRowsByAnalysisIdOutput {
    analysisId: string;
    teamClusterId?: string;
    config?: Record<string, unknown>;
    listings: AnalysisListingExportData[];
    subListings: AnalysisSubListingExportData[];
}

export interface SummarizeAnalysisResultInput {
    analysisId: string;
    teamId: string;
    exposureId?: string;
    maxRows?: number;
}

interface NumericColumnStats {
    kind: 'numeric';
    count: number;
    nullCount: number;
    min: number;
    max: number;
    mean: number;
    stddev: number;
}

interface CategoricalColumnValue {
    value: string;
    count: number;
}

interface CategoricalColumnStats {
    kind: 'categorical';
    count: number;
    nullCount: number;
    distinctCount: number;
    topValues: CategoricalColumnValue[];
}

export type ColumnStats = NumericColumnStats | CategoricalColumnStats;

export interface SummarizedColumn {
    name: string;
    stats: ColumnStats;
}

export interface SummarizedExposure {
    exposureId: string;
    exposureName: string;
    rowCount: number;
    columns: SummarizedColumn[];
}

export interface SummarizeAnalysisResultOutput {
    analysisId: string;
    pluginDisplayName: string;
    trajectoryName: string;
    status: string;
    hasResults: boolean;
    rowCount: number;
    sampledRows: number;
    truncated: boolean;
    exposures: SummarizedExposure[];
    note?: string;
}

export const LISTING_PAGE = {
    defaultLimit: 50,
    maxLimit: 200
};
