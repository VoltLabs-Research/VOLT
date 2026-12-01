import { usePages } from '@pollium/readable-react/query/usePages';
import { useQuery } from '@pollium/readable-react/query/useQuery';
import { pluginRoutes } from '@volt/contracts/modules/plugin/routes';
import { useEffect } from 'react';
import type { ListingRowByAnalysisData } from '@volt/contracts/modules/plugin/listing';

// The server's largest page; rows come newest timestep first.
const PAGE_LIMIT = 200;
// A run's rows are one per listing exposure and timestep; the report stops paging past this.
const MAX_ROWS = PAGE_LIMIT * 15;

/* The newest rows of a run, enough for the list's headline value and its recent trend. */
export const useRunLatestRows = (analysisId: string, enabled: boolean) => useQuery(
    pluginRoutes.getListingRowsByAnalysisId,
    { path: { analysisId }, query: { limit: PAGE_LIMIT } },
    { enabled, staleMs: 60_000 }
);

interface RunAllRows {
    rows: ListingRowByAnalysisData[];
    isLoading: boolean;
    error: Error | undefined;
    reload: () => void;
}

/* Every row of a run, paged in the background; the report draws from them once they are all in. */
export const useRunAllRows = (analysisId: string | undefined): RunAllRows => {
    const pages = usePages(
        pluginRoutes.getListingRowsByAnalysisId,
        analysisId ? { path: { analysisId } } : null,
        { limit: PAGE_LIMIT }
    );
    const { items, hasMore, loadingMore, loadMore, error } = pages;
    // A page that failed stops the paging; reload asks for it again.
    const wantsMore = hasMore && items.length < MAX_ROWS && !error;

    useEffect(() => {
        if (wantsMore && !loadingMore) loadMore();
    }, [wantsMore, loadingMore, loadMore]);

    return {
        rows: items,
        isLoading: (pages.loading && pages.data === null) || wantsMore,
        error,
        reload: pages.reload
    };
};
