import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { applySearchParamUpdates } from './use-search-params';

interface UseListingSearchReturn {
    search: string;
    setSearch: (search: string) => void;
};

/**
 * A listing's search, kept in the URL's `?search=` so a link opens the same rows. Pages are not: a
 * listing shows every page loaded so far and asks for the next by limit and offset.
 */
const useListingSearch = (): UseListingSearchReturn => {
    const [searchParams, setSearchParams] = useSearchParams();
    const search = searchParams.get('search') ?? '';

    const setSearch = useCallback((next: string) => {
        setSearchParams((prev) => applySearchParamUpdates(prev, { search: next === '' ? null : next }));
    }, [setSearchParams]);

    return { search, setSearch };
};

export default useListingSearch;
