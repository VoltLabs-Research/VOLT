import type { tags } from 'typia';

export interface GlobalSearchQuery{
    query?: string;
    // The most results of each kind.
    limit?: number & tags.Type<'uint32'> & tags.Minimum<1>;
}
