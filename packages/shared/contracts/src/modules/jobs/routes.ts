import { del, get, post } from '@pollium/readable-contracts/routing';
import type {
    RemoveTeamRunningJobsResponse,
    RetryTeamJobsResult,
    TeamJobsSnapshot
} from './domain';
import type { RemoveRunningJobsQuery, RetryTeamFailedJobsInput } from './http';

export const jobsRoutes = {
    // The team's jobs now; the browser channel's team.jobs.initial and team.job.updated keep it current.
    list: get<TeamJobsSnapshot>('/api/teams/:teamId/jobs'),
    removeRunningJobs: del<RemoveTeamRunningJobsResponse, RemoveRunningJobsQuery>('/api/teams/:teamId/jobs'),
    retryFailedJobs: post<RetryTeamFailedJobsInput, RetryTeamJobsResult>('/api/teams/:teamId/jobs/retries')
} as const;
