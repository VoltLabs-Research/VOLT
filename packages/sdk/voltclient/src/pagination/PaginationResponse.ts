/**
 * What a paginated answer says about its page: `{ data: [...], meta: { total, limit, offset } }`.
 * A server may add its own fields to `meta` (a listing's columns, say); they arrive in `Extra`.
 */
export type PageMeta<Extra extends object = Record<string, unknown>> = {
    total: number;
    limit: number;
    offset: number;
} & Partial<Extra>;

export interface PaginatedResponse<T, Extra extends object = Record<string, unknown>> {
    items: T[];
    meta: PageMeta<Extra>;
};

export interface PageInfo {
    /** 1-based number of this page. */
    page: number;
    totalPages: number;
    hasMore: boolean;
};

/** Page number, page count and whether more follow, from a page's `meta`. */
export const pageInfo = (meta: Pick<PageMeta, 'total' | 'limit' | 'offset'>): PageInfo => {
    const limit = Math.max(1, meta.limit);
    return {
        page: Math.floor(meta.offset / limit) + 1,
        totalPages: Math.max(1, Math.ceil(meta.total / limit)),
        hasMore: meta.offset + limit < meta.total
    };
};

/** The `limit`/`offset` query that asks for a 1-based page of `limit` items. */
export const pageQuery = (page: number, limit: number): { limit: number; offset: number } => ({
    limit,
    offset: Math.max(0, page - 1) * limit
});
