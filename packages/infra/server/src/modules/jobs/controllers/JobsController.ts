import { Route } from '@pollium/readable/http/Controller';
import { Body, IdParam, Query } from '@pollium/readable/http/params';
import { Middleware } from '@pollium/readable/http/middleware';
import { AuthenticatedController } from '@pollium/readable/auth/guards';
import { teamScoped } from '@modules/team/guards/team-scoped';
import { TeamArea } from '@volt/contracts/modules/team/access';
import jobsService from '@modules/jobs/services/JobsService';
import teamJobsService from '@modules/team/services/team-jobs/TeamJobsService';
import { jobsRoutes } from '@volt/contracts/modules/jobs/routes';
import type { RetryTeamFailedJobsInput } from '@volt/contracts/modules/jobs/http';

// The trajectory narrows the jobs of the path's team; jobs of any other team are never collected.
@Middleware(teamScoped(TeamArea.Trajectory))
export default class JobsController extends AuthenticatedController {
    @Route(jobsRoutes.list)
    list(@IdParam('teamId') teamId: string) {
        return teamJobsService.getInitialTeamJobs(teamId);
    }

    @Route(jobsRoutes.removeRunningJobs)
    removeRunningJobs(
        @IdParam('teamId') teamId: string,
        @Query('trajectoryId') trajectoryId: string
    ) {
        return jobsService.removeRunningJobs({
            teamId,
            trajectoryId
        });
    }

    @Route(jobsRoutes.retryFailedJobs)
    retryFailedJobs(
        @IdParam('teamId') teamId: string,
        @Body() input: RetryTeamFailedJobsInput
    ){
        return jobsService.retryFailedJobs({
            teamId,
            trajectoryId: input.trajectoryId
        });
    }
}
