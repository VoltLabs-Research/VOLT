import { get } from '@pollium/readable-contracts/routing';
import type { GlobalSearchResponse } from './domain';
import type { GlobalSearchQuery } from './http';

export const dashboardRoutes = {
    getGlobalSearch: get<GlobalSearchResponse, GlobalSearchQuery>('/api/teams/:teamId/search')
} as const;
