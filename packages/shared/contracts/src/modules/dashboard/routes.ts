import { get } from '@pollium/readable-contracts/routing';
import type { GlobalSearchResponse } from './domain';

export const dashboardRoutes = {
    getGlobalSearch: get<GlobalSearchResponse>('/api/teams/:teamId/search')
} as const;
