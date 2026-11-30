import AnalysisEntity from '@modules/analysis/models/Analysis';
import { buildAnalysisRelationOptions } from '@modules/analysis/services/AnalysisQueries';
import { paginate, type Page } from '@shared/persistence/paginate';

import type { AnalysisRelationName } from '@modules/analysis/contracts/analysis';
import type { Paginated } from '@pollium/readable/http/responses';
import type { FindOptionsOrder, FindOptionsWhere } from 'typeorm';

export const ANALYSIS_LIST_MAX_LIMIT = 1000;

export const ANALYSIS_LIST_PAGE = {
    defaultLimit: 100,
    maxLimit: ANALYSIS_LIST_MAX_LIMIT
};

// Every analysis a single query may return, for the callers that read them all at once.
export const ALL_ANALYSES_PAGE: Page = {
    limit: ANALYSIS_LIST_MAX_LIMIT,
    offset: 0
};

interface FindAnalysesOptions{
    where: FindOptionsWhere<AnalysisEntity>;
    relations?: readonly AnalysisRelationName[];
    order?: FindOptionsOrder<AnalysisEntity>;
    page: Page;
}

export const findAnalyses = async (options: FindAnalysesOptions): Promise<Paginated<AnalysisEntity>> => {
    const { where, relations, order, page } = options;

    const [analyses, total] = await AnalysisEntity.findAndCount({
        where,
        ...buildAnalysisRelationOptions(relations),
        ...(order === undefined ? {} : { order }),
        skip: page.offset,
        take: page.limit
    });

    return paginate([analyses, total], page);
};
