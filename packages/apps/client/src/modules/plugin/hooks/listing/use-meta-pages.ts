import { useQueries } from '@pollium/readable-react/query/useQueries';
import { keyOf } from '@pollium/readable-react/query/source';
import { useCallback, useMemo, useState } from 'react';

import { isAccessDeniedError, resolveErrorTitle } from '@/shared/errors/core/report-error';

import type { ListingRows } from '@/shared/ui/components/DocumentListing/use-listing-pages';
import type { ErrorCopy } from '@pollium/readable-react/errors/copy';
import type { PageMeta, PageOf } from '@pollium/readable-contracts/http';
import type { Endpoint } from '@pollium/readable-contracts/routing';
import type { QueryTarget } from '@pollium/readable-react/query/source';
import type { Pending } from '@pollium/readable-react/query/useQuery';

export interface MetaPages<T, X extends object> {
    items: T[];
    // The first page's meta: a listing's columns and sub-listings ride in it.
    meta: PageMeta<X> | null;
    loading: boolean;
    loadingMore: boolean;
    hasMore: boolean;
    error: Error | undefined;
    loadMore: () => void;
    reload: () => void;
}

const NO_ITEMS: never[] = [];

/**
 * A list read a page at a time by limit and offset, keeping each page's meta. Readable 0.5.0's
 * usePages hands out no meta, and a plugin listing's columns are in it; 0.5.1 adds it, and then
 * this goes for usePages. Each page is an ordinary answer, so a mutation on its branch refreshes it.
 */
const useMetaPages = <I, T, X extends object>(
    endpoint: Endpoint<I, PageOf<T, X>>,
    target: QueryTarget<I> | Pending,
    { limit, retry = 3 }: { limit: number; retry?: number }
): MetaPages<T, X> => {
    const listKey = target ? keyOf(endpoint, target) : null;
    // How many pages are on screen, for the list it was counted for: another list starts from one.
    const [shown, setShown] = useState({ listKey, count: 1 });
    const count = shown.listKey === listKey ? shown.count : 1;

    const targets = useMemo(() => {
        if (!target) return [];
        return Array.from({ length: count }, (_, index) => ({
            ...target,
            query: { ...target.query, limit, offset: index * limit }
        }));
    // listKey stands for the target, which callers build inline on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [listKey, count, limit]);
    const pages = useQueries(endpoint, targets, { retry });

    const items = useMemo(() => {
        const loaded = pages.flatMap((page) => page.data?.items ?? []);
        return loaded.length > 0 ? loaded : NO_ITEMS;
    }, [pages]);
    const first = pages[0];
    const last = pages[pages.length - 1];
    const meta = first?.data?.meta ?? null;
    const lastLoaded = last?.data !== null && last?.data !== undefined;
    const hasMore = meta !== null && lastLoaded && items.length < meta.total;
    const loadingMore = pages.length > 1 && Boolean(last?.loading);

    const loadMore = useCallback(() => {
        if (!hasMore || loadingMore) return;
        setShown({ listKey, count: count + 1 });
    }, [count, hasMore, listKey, loadingMore]);

    const reload = useCallback(() => {
        pages.forEach((page) => page.reload());
    }, [pages]);

    return {
        items,
        meta,
        loading: Boolean(first?.loading) && first?.data === null,
        loadingMore,
        hasMore,
        error: pages.find((page) => page.error)?.error,
        loadMore,
        reload
    };
};

export default useMetaPages;

/** The pages as a DocumentListing draws them. */
export const useMetaPageRows = <T, X extends object>(
    pages: MetaPages<T, X>,
    failedTitle: string,
    copy?: ErrorCopy
): ListingRows<T> => {
    const { items, loading, loadingMore, hasMore, error, loadMore, reload } = pages;
    return useMemo(() => ({
        data: items,
        isLoading: loading,
        isFetchingMore: loadingMore,
        hasMore,
        error: error ? resolveErrorTitle(error, failedTitle, copy) : null,
        isAccessDenied: isAccessDeniedError(error),
        handleLoadMore: loadMore,
        refresh: reload
    }), [copy, error, failedTitle, hasMore, items, loadMore, loading, loadingMore, reload]);
};
