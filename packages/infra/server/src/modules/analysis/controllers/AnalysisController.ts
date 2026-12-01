import { Route, Status } from '@pollium/readable/http/Controller';
import { IdParam, Param, Query, parsePagination } from '@pollium/readable/http/params';
import { Middleware } from '@pollium/readable/http/middleware';
import { AuthenticatedController } from '@pollium/readable/auth/guards';
import { CurrentUser } from '@pollium/readable/auth/params';
import { teamScoped } from '@modules/team/guards/team-scoped';
import { Resource } from '@core/constants/resources';
import analysisService, { ANALYSIS_PAGE, ANALYSIS_SEARCH_PAGE } from '@modules/analysis/services/AnalysisService';
import { analysisRoutes } from '@volt/contracts/modules/analysis/routes';

interface AnalysisListQuery {
    trajectoryId?: string;
    search?: string;
    page?: string;
    limit?: string;
    offset?: string;
}

@Middleware(teamScoped(Resource.ANALYSIS))
export default class AnalysisController extends AuthenticatedController {
    // A search pages by its own, shorter, default; the page is read once the query says which it is.
    @Route(analysisRoutes.listByTeamId)
    listByTeamId(
        @IdParam('teamId') teamId: string,
        @Query() query: AnalysisListQuery
    ) {
        if (query.trajectoryId !== undefined) {
            return analysisService.getAnalysesByTrajectoryId({
                teamId,
                trajectoryId: query.trajectoryId
            }, parsePagination(query, ANALYSIS_PAGE));
        }

        return analysisService.getAnalysesByTeamId({
            teamId,
            search: query.search
        }, parsePagination(query, query.search?.trim() ? ANALYSIS_SEARCH_PAGE : ANALYSIS_PAGE));
    }

    @Route(analysisRoutes.getFrameLog)
    getFrameLog(
        @IdParam('teamId') teamId: string,
        @IdParam('analysisId') analysisId: string,
        @Param('timestep') timestep: string,
        @Query('afterCursor') afterCursor?: string
    ) {
        return analysisService.getAnalysisFrameLog({
            teamId,
            analysisId,
            timestep: Number(timestep),
            afterCursor
        });
    }

    @Route(analysisRoutes.retryFailedFrames)
    retryFailedFrames(
        @IdParam('teamId') teamId: string,
        @IdParam('analysisId') analysisId: string,
        @CurrentUser() userId: string
    ) {
        return analysisService.retryFailedFrames({
            teamId,
            analysisId,
            userId
        });
    }

    @Route(analysisRoutes.getById)
    getById(
        @IdParam('teamId') teamId: string,
        @IdParam('analysisId') analysisId: string
    ){
        return analysisService.getAnalysisById({
            teamId,
            analysisId
        });
    }

    @Route(analysisRoutes.remove)
    @Status(204)
    async deleteById(
        @IdParam('teamId') teamId: string,
        @IdParam('analysisId') analysisId: string,
        @CurrentUser() userId: string
    ) {
        await analysisService.deleteAnalysisById({
            teamId,
            analysisId,
            userId
        });
    }
}
