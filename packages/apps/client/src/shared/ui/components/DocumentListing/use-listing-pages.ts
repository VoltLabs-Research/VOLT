import { isAccessDeniedError, resolveErrorTitle } from '@/shared/errors/core/report-error';
import useListingSearch from '@/shared/ui/hooks/use-listing-search';
import { usePages } from '@pollium/readable-react/query/usePages';
import { useMemo } from 'react';
import type { Identifiable } from '@/shared/contracts/entity';
import type { ErrorCopy } from '@pollium/readable-react/errors/copy';
import type { PageOf } from '@pollium/readable-contracts/http';
import type { Endpoint } from '@pollium/readable-contracts/routing';
import type { QueryTarget } from '@pollium/readable-react/query/source';
import type { ItemOf, Pages } from '@pollium/readable-react/query/usePages';

/** What a listing draws from: its rows so far and how to ask for more. */
export interface ListingRows<T> {
    data: T[];
    isLoading: boolean;
    isFetchingMore: boolean;
    hasMore: boolean;
    error: string | null;
    isAccessDenied: boolean;
    handleLoadMore: () => void;
    refresh: () => void;
}

interface ListingPagesOptions<T> {
    // How many rows each page asks for.
    limit?: number;
    enabled?: boolean;
    // What a failed first load says when the code has no copy.
    failedTitle?: string;
    // The domain's error copy, from copyFor() over its error table.
    copy?: ErrorCopy;
    transform?: (rows: T[]) => T[];
}

type ListedPages = Pick<Pages<unknown>, 'loading' | 'loadingMore' | 'hasMore' | 'error' | 'loadMore' | 'reload'>;

const DEFAULT_LIMIT = 20;

// A 5xx or a dropped network is worth asking again; a 4xx answers the same every time.
const RETRIES = 3;

/**
 * A listing's rows, read with usePages by limit and offset from an endpoint that answers a page. The
 * listing's search is the URL's `?search=`, sent as the endpoint's `search` query; a page number is no
 * longer kept in the URL, as every page loaded so far is on screen.
 */
const useListingPages = <I, O extends PageOf<Identifiable>>(
    endpoint: Endpoint<I, O>,
    target: QueryTarget<I> = {} as QueryTarget<I>,
    { limit = DEFAULT_LIMIT, enabled = true, failedTitle = 'Failed to fetch data', copy, transform }: ListingPagesOptions<ItemOf<O>> = {}
): ListingRows<ItemOf<O>> => {
    const search = useListingSearch().search.trim();
    const query = search ? { ...target.query, search } : target.query;

    const pages = usePages(endpoint, { ...target, query }, { limit, enabled, retry: RETRIES });
    const { items } = pages;

    // A row created or removed while the list is read moves the rest across pages; one row seen on
    // two pages shows once.
    const data = useMemo(() => {
        const seen = new Set<string>();
        const rows = items.filter((row) => !seen.has(row._id) && Boolean(seen.add(row._id)));
        return transform ? transform(rows) : rows;
    }, [items, transform]);

    return useListingRows(pages, data, failedTitle, copy);
};

export default useListingPages;

/** A list read with usePages as a DocumentListing draws it: `data` are the rows it shows. */
export const useListingRows = <T>(
    { loading, loadingMore, hasMore, error, loadMore, reload }: ListedPages,
    data: T[],
    failedTitle: string,
    copy?: ErrorCopy
): ListingRows<T> => useMemo(() => ({
    data,
    isLoading: loading,
    isFetchingMore: loadingMore,
    hasMore,
    error: error ? resolveErrorTitle(error, failedTitle, copy) : null,
    isAccessDenied: isAccessDeniedError(error),
    handleLoadMore: loadMore,
    refresh: reload
}), [copy, data, error, failedTitle, hasMore, loadMore, loading, loadingMore, reload]);
