import { usePages } from '@pollium/readable-react/query/usePages';
import { useEffect } from 'react';
import type { PageOf } from '@pollium/readable-contracts/http';
import type { Endpoint } from '@pollium/readable-contracts/routing';
import type { QueryTarget } from '@pollium/readable-react/query/source';
import type { Pending } from '@pollium/readable-react/query/useQuery';
import type { ExtraOf, ItemOf, PagedQuery, Pages } from '@pollium/readable-react/query/usePages';

const DEFAULT_LIMIT = 100;

/**
 * Every row of a paged list, for a picker or a lookup that needs them all (a team's roles, its
 * members): pages are asked one after another until the api says there are no more.
 */
const useAllPages = <I, O extends PageOf<unknown>, Q extends object = object>(
    endpoint: Endpoint<I, O, Q>,
    target: QueryTarget<I, PagedQuery<Q>> | Pending,
    limit = DEFAULT_LIMIT
): Pages<ItemOf<O>, ExtraOf<O>> => {
    // The target is checked against the endpoint's query above; usePages cannot read a generic one.
    const pages = usePages<I, O>(endpoint, target as QueryTarget<I> | Pending, { limit });
    const { hasMore, loadingMore, fetching, error, loadMore } = pages;

    useEffect(() => {
        if (hasMore && !loadingMore && !fetching && !error) loadMore();
    }, [error, fetching, hasMore, loadMore, loadingMore]);

    return pages;
};

export default useAllPages;
