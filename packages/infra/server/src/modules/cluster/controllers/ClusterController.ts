import { Route, Status } from '@pollium/readable/http/Controller';
import { Body, Pagination, IdParam, Query, type Page } from '@pollium/readable/http/params';
import { Middleware, RateLimit } from '@pollium/readable/http/middleware';
import { AuthenticatedController } from '@pollium/readable/auth/guards';
import { CurrentUser } from '@pollium/readable/auth/params';
import { teamScoped } from '@modules/team/guards/team-scoped';
import { TeamArea } from '@volt/contracts/modules/team/access';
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

@Middleware(teamScoped(TeamArea.Cluster))
export default class ClusterController extends AuthenticatedController {
    @Route(teamClusterRoutes.list)
    listByTeamId(
        @IdParam('teamId') teamId: string,
        @Pagination(TEAM_CLUSTER_PAGE) page: Page,
        @Query('search') search?: string
    ){
        return clusterService.listByTeamId(teamId, page, search);
    }

    @Route(teamClusterRoutes.create)
    @Status(201)
    create(
        @IdParam('teamId') teamId: string,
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
        @IdParam('teamId') teamId: string,
        @IdParam('teamClusterId') teamClusterId: string
    ){
        return clusterService.getById({
            teamId,
            teamClusterId
        });
    }

    @Route(teamClusterRoutes.getRuntimeSnapshot)
    getRuntimeSnapshot(
        @IdParam('teamId') teamId: string,
        @IdParam('teamClusterId') teamClusterId: string
    ){
        return clusterRuntimeSettingsService.getRuntimeSnapshot({
            teamId,
            teamClusterId
        });
    }

    @Route(teamClusterRoutes.updateQueueConcurrency)
    updateQueueConcurrency(
        @IdParam('teamId') teamId: string,
        @IdParam('teamClusterId') teamClusterId: string,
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
        @IdParam('teamId') teamId: string,
        @IdParam('teamClusterId') teamClusterId: string,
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
        @IdParam('teamId') teamId: string,
        @IdParam('teamClusterId') teamClusterId: string,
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
        @IdParam('teamId') teamId: string,
        @IdParam('teamClusterId') teamClusterId: string,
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
        @IdParam('teamId') teamId: string,
        @IdParam('teamClusterId') teamClusterId: string
    ){
        return clusterRuntimeSettingsService.getResourceLimits({
            teamId,
            teamClusterId
        });
    }

    @Route(teamClusterRoutes.createRemoteAccessSession)
    @RateLimit(PASSWORD_CONFIRMED_LIMIT)
    createRemoteAccessSession(
        @IdParam('teamId') teamId: string,
        @IdParam('teamClusterId') teamClusterId: string,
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

    // Browsing the cluster machine's files is for members, not for viewers.
    @Middleware(teamScoped(TeamArea.Team))
    @Route(teamClusterRoutes.listRemoteExplorerEntries)
    listRemoteExplorerEntries(
        @IdParam('teamId') teamId: string,
        @IdParam('teamClusterId') teamClusterId: string,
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

    @Middleware(teamScoped(TeamArea.Team))
    @Route(teamClusterRoutes.getRemoteExplorerNode)
    getRemoteExplorerNode(
        @IdParam('teamId') teamId: string,
        @IdParam('teamClusterId') teamClusterId: string,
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

    @Middleware(teamScoped(TeamArea.Team))
    @Route(teamClusterRoutes.downloadRemoteExplorerObject)
    downloadRemoteExplorerObject(
        @IdParam('teamId') teamId: string,
        @IdParam('teamClusterId') teamClusterId: string,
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
        @IdParam('teamId') teamId: string,
        @IdParam('teamClusterId') teamClusterId: string,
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
        @IdParam('teamId') teamId: string,
        @IdParam('teamClusterId') teamClusterId: string,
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
        @IdParam('teamId') teamId: string,
        @IdParam('teamClusterId') teamClusterId: string,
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
