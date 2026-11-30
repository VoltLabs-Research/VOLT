import type { GlobalSearchResponse } from '@volt/contracts/modules/dashboard/domain';

export type GlobalSearchSectionKey = keyof GlobalSearchResponse;

export const EMPTY_GLOBAL_SEARCH_RESULTS: GlobalSearchResponse = {
    analyses: [],
    trajectories: [],
    teams: [],
    plugins: []
};

export const MIN_SEARCH_QUERY_LENGTH = 2;
