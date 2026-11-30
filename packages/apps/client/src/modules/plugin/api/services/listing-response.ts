import type { ListingRowData } from '@volt/contracts/modules/plugin/listing';
import type { GetPluginListingResponse } from '@/modules/plugin/api/services/listing-service';

interface RawListingData {
    data: ListingRowData[];
    total: number;
    page: number;
    totalPages: number;
    limit: number;
    _meta?: GetPluginListingResponse['_meta'];
}

export interface RawListingResponse {
    data: RawListingData;
}

export const mapRawListingResponse = (result: RawListingResponse): GetPluginListingResponse => {
    const inner = result.data;

    return {
        items: inner.data,
        meta: { total: inner.total, limit: inner.limit, offset: (inner.page - 1) * inner.limit },
        ...(inner._meta ? { _meta: inner._meta } : {})
    };
};
