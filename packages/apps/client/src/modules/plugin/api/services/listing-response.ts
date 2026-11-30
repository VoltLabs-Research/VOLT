import type { PageMeta } from '@pollium/readable-contracts/http';
import type {
    ListingRowData,
    PluginListingMeta,
    SubListingMeta,
    SubListingRowData
} from '@volt/contracts/modules/plugin/listing';
import type { GetPluginListingResponse, GetSubListingResponse } from '@/modules/plugin/api/services/listing-service';

/** A listing page as the api sends it: the rows, and the listing's columns in the page's meta. */
export interface RawListingResponse {
    data: ListingRowData[];
    meta: PageMeta<PluginListingMeta>;
}

export interface RawSubListingResponse {
    data: SubListingRowData[];
    meta: PageMeta<SubListingMeta>;
}

export const mapRawListingResponse = ({ data, meta }: RawListingResponse): GetPluginListingResponse => {
    const { total, limit, offset, ...listing } = meta;

    return {
        items: data,
        meta: { total, limit, offset },
        _meta: listing
    };
};

export const mapRawSubListingResponse = ({ data, meta }: RawSubListingResponse): GetSubListingResponse => ({
    subListingName: meta.subListingName,
    columns: meta.columns,
    rows: data,
    total: meta.total,
    page: meta.limit > 0 ? Math.floor(meta.offset / meta.limit) + 1 : 1,
    totalPages: meta.limit > 0 ? Math.max(1, Math.ceil(meta.total / meta.limit)) : 1,
    limit: meta.limit
});
