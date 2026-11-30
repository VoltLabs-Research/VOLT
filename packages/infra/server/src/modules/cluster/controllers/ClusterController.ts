import { Route, Status } from '@pollium/readable/http/Controller';
import { Body, Pagination, Param, Query, type Page } from '@pollium/readable/http/params';
import { Middleware, RateLimit } from '@pollium/readable/http/middleware';
import { AuthenticatedController } from '@pollium/readable/auth/guards';
import { CurrentUser } from '@pollium/readable/auth/params';
import { teamScoped } from '@modules/team/guards/team-scoped';
import { Resource } from '@core/constants/resources';
import clusterService, { CLUSTER_TRANSFER_JOB_PAGE, TEAM_CLUSTER_PAGE } from '@modules/cluster/services/core/ClusterService';
import clusterRemoteExplorerService from '@modules/cluster/services/remote-explorer/ClusterRemoteExplorerService';
import clusterRuntimeSettingsService from '@modules/cluster/services/core/ClusterRuntimeSettingsService';
import { teamClusterRoutes } from '@volt/contracts/modules/cluster/routes';
import type { ClusterTransferJobState, TeamClusterRemoteAccessTarget } from '@volt/contracts/modules/cluster/domain';
import type {
    CreateTeamClusterInput,
    CreateTeamClusterRemoteAccessSessionInput,
    CreateTeamClusterTransferRequestInput,
    DeleteTeamClusterInput,
    RevealTeamClusterCredentialsInput,
    UpdateTeamClusterQueueConcurrencyInput,
    UpdateTeamClusterRoleInput
} from '@volt/contracts/modules/cluster/http';

// Confirming the account password guards what these reveal or destroy, so guesses are capped.
const PASSWORD_CONFIRMED_LIMIT = {
    max: 5,
    window: '15m'
} as const;

@Middleware(teamScoped(Resource.TEAM))
export default class ClusterController extends AuthenticatedController {
    @Route(teamClusterRoutes.list)
    listByTeamId(
        @Param('teamId') teamId: string,
        @Pagination(TEAM_CLUSTER_PAGE) page: Page,
        @Query('search') search?: string
    ){
        return clusterService.listByTeamId(teamId, page, search);
    }

    @Route(teamClusterRoutes.create)
    @Status(201)
    create(
        @Param('teamId') teamId: string,
        @CurrentUser() userId: string,
        @Body() input: CreateTeamClusterInput
    ){
        return clusterService.create({
            teamId,
            userId,
            name: input.name
        });
    }

    @Route(teamClusterRoutes.getById)
    getById(
        @Param('teamId') teamId: string,
        @Param('teamClusterId') teamClusterId: string
    ){
        return clusterService.getById({
            teamId,
            teamClusterId
        });
    }

    @Route(teamClusterRoutes.getRuntimeSnapshot)
    getRuntimeSnapshot(
        @Param('teamId') teamId: string,
        @Param('teamClusterId') teamClusterId: string
    ){
        return clusterRuntimeSettingsService.getRuntimeSnapshot({
            teamId,
            teamClusterId
        });
    }

    @Route(teamClusterRoutes.updateQueueConcurrency)
    updateQueueConcurrency(
        @Param('teamId') teamId: string,
        @Param('teamClusterId') teamClusterId: string,
        @Body() input: UpdateTeamClusterQueueConcurrencyInput
    ){
        return clusterRuntimeSettingsService.updateQueueConcurrency({
            teamId,
            teamClusterId,
            queueConcurrency: input.queueConcurrency,
            queueScopeLimits: input.queueScopeLimits
        });
    }

    @Route(teamClusterRoutes.updateRole)
    updateRole(
        @Param('teamId') teamId: string,
        @Param('teamClusterId') teamClusterId: string,
        @CurrentUser() userId: string,
        @Body() input: UpdateTeamClusterRoleInput
    ){
        return clusterRuntimeSettingsService.updateRole({
            teamId,
            teamClusterId,
            userId,
            role: input.role
        });
    }

    @Route(teamClusterRoutes.listTransferJobs)
    listTransferJobs(
        @Param('teamId') teamId: string,
        @Param('teamClusterId') teamClusterId: string,
        @Pagination(CLUSTER_TRANSFER_JOB_PAGE) page: Page,
        @Query('state') state?: ClusterTransferJobState
    ){
        return clusterService.listTransferJobs({
            teamId,
            teamClusterId,
            state
        }, page);
    }

    @Route(teamClusterRoutes.createTransferRequest)
    createTransferRequest(
        @Param('teamId') teamId: string,
        @Param('teamClusterId') teamClusterId: string,
        @CurrentUser() userId: string,
        @Body() input: CreateTeamClusterTransferRequestInput
    ){
        return clusterService.createTransferRequest({
            teamId,
            teamClusterId,
            destinationClusterId: input.destinationClusterId,
            authenticatedUserId: userId
        });
    }

    @Route(teamClusterRoutes.getResourceLimits)
    getResourceLimits(
        @Param('teamId') teamId: string,
        @Param('teamClusterId') teamClusterId: string
    ){
        return clusterRuntimeSettingsService.getResourceLimits({
            teamId,
            teamClusterId
        });
    }

    @Route(teamClusterRoutes.createRemoteAccessSession)
    @RateLimit(PASSWORD_CONFIRMED_LIMIT)
    createRemoteAccessSession(
        @Param('teamId') teamId: string,
        @Param('teamClusterId') teamClusterId: string,
        @CurrentUser() userId: string,
        @Body() input: CreateTeamClusterRemoteAccessSessionInput
    ){
        return clusterRemoteExplorerService.createRemoteAccessSession({
            teamId,
            teamClusterId,
            userId,
            password: input.password,
            target: input.target
        });
    }

    @Route(teamClusterRoutes.listRemoteExplorerEntries)
    listRemoteExplorerEntries(
        @Param('teamId') teamId: string,
        @Param('teamClusterId') teamClusterId: string,
        @CurrentUser() userId: string,
        @Query('sessionId') sessionId: string,
        @Query('target') target: TeamClusterRemoteAccessTarget,
        @Query('path') path: string
    ){
        return clusterRemoteExplorerService.listRemoteExplorerEntries({
            teamId,
            teamClusterId,
            userId,
            sessionId,
            target,
            path
        });
    }

    @Route(teamClusterRoutes.getRemoteExplorerNode)
    getRemoteExplorerNode(
        @Param('teamId') teamId: string,
        @Param('teamClusterId') teamClusterId: string,
        @CurrentUser() userId: string,
        @Query('sessionId') sessionId: string,
        @Query('target') target: TeamClusterRemoteAccessTarget,
        @Query('path') path: string
    ){
        return clusterRemoteExplorerService.getRemoteExplorerNode({
            teamId,
            teamClusterId,
            userId,
            sessionId,
            target,
            path
        });
    }

    @Route(teamClusterRoutes.downloadRemoteExplorerObject)
    downloadRemoteExplorerObject(
        @Param('teamId') teamId: string,
        @Param('teamClusterId') teamClusterId: string,
        @CurrentUser() userId: string,
        @Query('sessionId') sessionId: string,
        @Query('target') target: TeamClusterRemoteAccessTarget,
        @Query('path') path: string
    ){
        return clusterRemoteExplorerService.downloadRemoteExplorerObject({
            teamId,
            teamClusterId,
            userId,
            sessionId,
            target,
            path
        });
    }

    @Route(teamClusterRoutes.regenerateEnrollmentToken)
    regenerateEnrollmentToken(
        @Param('teamId') teamId: string,
        @Param('teamClusterId') teamClusterId: string,
        @CurrentUser() userId: string
    ){
        return clusterService.regenerateEnrollmentToken({
            teamId,
            teamClusterId,
            userId
        });
    }

    @Route(teamClusterRoutes.revealCredentials)
    @RateLimit(PASSWORD_CONFIRMED_LIMIT)
    revealCredentials(
        @Param('teamId') teamId: string,
        @Param('teamClusterId') teamClusterId: string,
        @CurrentUser() userId: string,
        @Body() input: RevealTeamClusterCredentialsInput
    ){
        return clusterService.revealCredentials({
            teamId,
            teamClusterId,
            userId,
            password: input.password
        });
    }

    @Route(teamClusterRoutes.deleteById)
    @RateLimit(PASSWORD_CONFIRMED_LIMIT)
    deleteById(
        @Param('teamId') teamId: string,
        @Param('teamClusterId') teamClusterId: string,
        @CurrentUser() userId: string,
        @Body() input: DeleteTeamClusterInput
    ){
        return clusterService.deleteById({
            teamId,
            teamClusterId,
            userId,
            password: input.password
        });
    }
}
