import queryClient from './query-client';
import type { PageMeta, PaginatedResponse } from '@voltstack/voltclient';
import type { Identifiable } from '@/shared/contracts/entity';
import type { Query, QueryKey } from '@tanstack/react-query';

export type QueryDataSnapshot = Array<[QueryKey, unknown]>;

export const upsertEntityInList = <T extends Identifiable>(
    page: PaginatedResponse<T>,
    entity: T
): PaginatedResponse<T> => {
    const exists = page.items.some((e) => e._id === entity._id);
    const items = exists
        ? page.items.map((e) => (e._id === entity._id ? {
            ...e,
            ...entity
        } : e))
        : [entity, ...page.items].slice(0, page.meta.limit);
    return {
        ...page,
        items,
        meta: exists ? page.meta : adjustTotal(page.meta, 1)
    };
};

export const removeEntityFromList = <T extends Identifiable>(
    page: PaginatedResponse<T>,
    id: string
): PaginatedResponse<T> => {
    const items = page.items.filter((e) => e._id !== id);
    const removedCount = page.items.length - items.length;

    if (removedCount === 0) {
        return page;
    }

    return {
        ...page,
        items,
        meta: adjustTotal(page.meta, -removedCount)
    };
};

export const patchPaginatedPage = <T extends Identifiable>(
    keyPrefix: QueryKey,
    updater: (current: PaginatedResponse<T>) => PaginatedResponse<T>
): void => {
    queryClient.setQueriesData<PaginatedResponse<T>>(
        { queryKey: keyPrefix },
        (current) => {
            if (!current || !Array.isArray(current.items)) return current;
            return updater(current);
        }
    );
};

export const batchInvalidateQueries = (keys: QueryKey[]): Promise<void[]> => {
    return Promise.all(
        keys.map((key) => queryClient.invalidateQueries({ queryKey: key }))
    );
};

export const snapshotQueries = (predicate: (query: Query) => boolean): QueryDataSnapshot => {
    return queryClient.getQueriesData<unknown>({ predicate });
};

export const restoreQueryDataSnapshot = (snapshot: QueryDataSnapshot): void => {
    snapshot.forEach(([queryKey, data]) => {
        queryClient.setQueryData(queryKey, data);
    });
};

const adjustTotal = (meta: PageMeta, delta: number): PageMeta => ({
    ...meta,
    total: Math.max(0, meta.total + delta)
});
