import type { Page } from '@shared/persistence/paginate';

const ANALYSIS_LIST_MAX_LIMIT = 1000;

export const ANALYSIS_LIST_PAGE = {
    defaultLimit: 100,
    maxLimit: ANALYSIS_LIST_MAX_LIMIT
};

// Every analysis a single query may return, for the callers that read them all at once.
export const ALL_ANALYSES_PAGE: Page = {
    limit: ANALYSIS_LIST_MAX_LIMIT,
    offset: 0
};
