import type { ListingExportFormat } from '@volt/contracts/modules/plugin/http';

// A const and not an enum, so the format a request's query names is one without a cast.
export const ExportType = {
    Json: 'json',
    Csv: 'csv'
} as const satisfies Record<string, ListingExportFormat>;

export type ExportType = typeof ExportType[keyof typeof ExportType];
