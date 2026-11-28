import type { PaginatedResponse } from '@voltstack/voltclient';

interface EmptyPaginationParams {
    page?: number | string;
    limit?: number | string;
}

export const createEmptyPaginatedResponse = <T>(
    params: EmptyPaginationParams
): PaginatedResponse<T> => {
    const limit = Math.max(1, Number(params.limit) || 20);
    return {
        items: [],
        meta: { total: 0, limit, offset: (Math.max(1, Number(params.page) || 1) - 1) * limit }
    };
};
