import { Route } from '@pollium/readable/http/Controller';
import { IdParam, Query } from '@pollium/readable/http/params';
import { Middleware } from '@pollium/readable/http/middleware';
import { AuthenticatedController } from '@pollium/readable/auth/guards';
import { CurrentUser } from '@pollium/readable/auth/params';
import { teamScoped } from '@modules/team/guards/team-scoped';
import { Resource } from '@core/constants/resources';
import dailyActivityService from '@modules/daily-activity/services/DailyActivityService';
import { dailyActivityRoutes } from '@volt/contracts/modules/daily-activity/routes';
import type { DailyActivityQuery } from '@volt/contracts/modules/daily-activity/http';

@Middleware(teamScoped(Resource.DAILY_ACTIVITY))
export default class DailyActivityController extends AuthenticatedController {
    @Route(dailyActivityRoutes.getTeamActivitySummary)
    async getTeamActivitySummary(
        @IdParam('teamId') teamId: string,
        @CurrentUser() userId: string,
        @Query() query: DailyActivityQuery
    ) {
        const result = await dailyActivityService.getTeamActivitySummary({
            teamId,
            range: query.range,
            userId: query.scope === 'self' ? userId : undefined
        });
        return result.records;
    }
}
