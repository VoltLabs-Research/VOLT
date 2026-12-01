import type { PageQuery } from '@pollium/readable-contracts/http';

// A trajectory's analyses, or the team's matching a search.
export interface AnalysisListQuery extends PageQuery{
    trajectoryId?: string;
    search?: string;
}
