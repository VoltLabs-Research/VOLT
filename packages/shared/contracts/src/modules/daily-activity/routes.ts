import { get } from '@pollium/readable-contracts/routing';
import type { DailyActivity } from './domain';
import type { DailyActivityQuery } from './http';

export const dailyActivityRoutes = {
    getTeamActivitySummary: get<DailyActivity[], DailyActivityQuery>('/api/teams/:teamId/daily-activities')
} as const;
