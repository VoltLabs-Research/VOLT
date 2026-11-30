import { createService, paginated, serviceRoutes } from '@/app/core/http/utils/create-service';
import { pluginRoutes } from '@volt/contracts/modules/plugin/routes';
import type { PaginatedResponse } from '@voltstack/voltclient';
import type { Plugin } from '@volt/contracts/modules/plugin/plugin';
import type { PluginTeamClusterOption } from '@volt/contracts/modules/plugin/plugin';
import type { RegistryPackageSummary } from '@volt/contracts/modules/plugin/registry';
import type { PageOf } from '@pollium/readable-contracts/http';
import type { ExecutePipelineResponse } from '@volt/contracts/modules/plugin/plugin';
import type { PipelineRun } from '@volt/contracts/modules/plugin/pipeline-run';
import type {
    ExecutePipelineInput,
    InstallRegistryPluginInput,
    UpdatePipelineRunInput
} from '@volt/contracts/modules/plugin/http';

export type ExecutePipelineParams = { trajectoryId: string } & ExecutePipelineInput;

export interface GetPluginInput {
    pluginId: string;
}

export interface GetPluginsInput {
    page: number;
    limit: number;
    search?: string;
    status?: string;
}

export interface SearchRegistryInput {
    q?: string;
    page?: number;
    limit?: number;
}

export interface ListPluginTeamClustersInput {
    teamId: string;
    page: number;
    limit: number;
}

export interface ListPipelineRunsInput {
    trajectoryId: string;
    page?: number;
    limit?: number;
}

export type UpdatePipelineRunParams = {
    trajectoryId: string;
    pipelineRunId: string;
} & UpdatePipelineRunInput;

export interface DeletePipelineRunParams {
    trajectoryId: string;
    pipelineRunId: string;
}

export type ListPluginTeamClustersResponse = PaginatedResponse<PluginTeamClusterOption>;

const routes = serviceRoutes('/teams', { rbac: true });

// What the canvas, the marketplace and the pipeline runs still read through the old client; the
// plugin pages read the contract routes with readable-react.
const endpoints = {
    getAll: paginated<GetPluginsInput, PaginatedResponse<Plugin>>(routes.path(pluginRoutes.list)),
    getById: routes.route<GetPluginInput, Plugin>(pluginRoutes.get),
    // A page of the registry, read as { items, meta } like the other lists.
    searchRegistry: paginated<SearchRegistryInput, PageOf<RegistryPackageSummary>>(routes.path(pluginRoutes.searchRegistry), {
        query: ({ q, page, limit }) => ({
            ...(q?.trim() ? { q: q.trim() } : {}),
            ...(page ? { page } : {}),
            ...(limit ? { limit } : {})
        })
    }),
    installRegistryPlugin: routes.route<InstallRegistryPluginInput, Plugin>(pluginRoutes.installRegistry),
    executePipeline: routes.route<ExecutePipelineParams, ExecutePipelineResponse>(pluginRoutes.executePipeline),
    listPipelineRuns: paginated<ListPipelineRunsInput, PaginatedResponse<PipelineRun>>(
        routes.path(pluginRoutes.listPipelineRuns)
    ),
    updatePipelineRun: routes.route<UpdatePipelineRunParams, PipelineRun>(pluginRoutes.updatePipelineRun),
    deletePipelineRun: routes.route<DeletePipelineRunParams, void>(pluginRoutes.deletePipelineRun, { unwrap: 'void' }),
    listTeamClusters: paginated<ListPluginTeamClustersInput, ListPluginTeamClustersResponse>('/:teamId/clusters', {
        client: 'teamClusters'
    })
};

export default createService({
    clients: {
        default: {
            basePath: '/teams',
            useRBAC: true
        },
        teamClusters: {
            basePath: '/teams',
            useRBAC: false
        }
    }
}, endpoints);
