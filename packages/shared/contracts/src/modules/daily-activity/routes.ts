import { get } from '@pollium/readable-contracts/routing';
import type { DailyActivity } from './domain';

export const dailyActivityRoutes = {
    getTeamActivitySummary: get<DailyActivity[]>('/api/teams/:teamId/daily-activities')
} as const;
