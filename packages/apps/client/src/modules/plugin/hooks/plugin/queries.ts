// Still on react-query: the canvas reads the pipeline runs, the run and execution mutations, the
// plugin by id (through its own access) and the plugin clusters from here, and the marketplace
// (being edited by the user) reads the registry, the installed plugins and the install.
import queryClient from '@/shared/query/query-client';
import { buildCanvasDataAccess } from '@/modules/canvas/api/access/build-canvas-data-access';
import { DEFAULT_CANVAS_ACCESS_STATE } from '@/modules/canvas/contracts/data-access';
import { useCanvasAccessStore, withAccessMode } from '@/modules/canvas/api/access/use-canvas-access-store';
import { batchInvalidateQueries } from '@/shared/query/cache-utils';
import { syncPluginEntityCaches } from './catalog-query';
import { pluginRoutes } from '@volt/contracts/modules/plugin/routes';
import { invalidate } from '@pollium/readable-react/query/useMutation';
import { createMutation } from '@/shared/query/create-mutation';
import { createQuery } from '@/shared/query/create-query';
import { buildKeys } from '@/shared/query/query-keys';
import type { PaginatedResponse } from '@voltstack/voltclient';
import pluginService from '../../api/services/plugin-service';
import type { Plugin } from '@volt/contracts/modules/plugin/plugin';
import type { RegistryPackageSummary } from '@volt/contracts/modules/plugin/registry';
import type { PageOf } from '@pollium/readable-contracts/http';
import type { DeletePipelineRunParams, ExecutePipelineParams, GetPluginInput, GetPluginsInput, ListPipelineRunsInput, ListPluginTeamClustersInput, ListPluginTeamClustersResponse, SearchRegistryInput, UpdatePipelineRunParams } from '../../api/services/plugin-service';
import type { InstallRegistryPluginInput } from '@volt/contracts/modules/plugin/http';
import type { PipelineRun } from '@volt/contracts/modules/plugin/pipeline-run';
import type { ExecutePipelineResponse } from '@volt/contracts/modules/plugin/plugin';

const pluginBaseKeys = buildKeys<{
    all: void;
    byId: void;
    pluginById: GetPluginInput;
}>('plugins');

const catalogKeys = buildKeys<{
    list: GetPluginsInput;
}>(['plugins', 'catalog']);

const teamClusterKeys = buildKeys<{
    list: ListPluginTeamClustersInput;
}>(['plugins', 'team-clusters']);

const registrySearchKeys = buildKeys<{
    list: SearchRegistryInput;
}>(['plugins', 'registry', 'search']);

const pipelineRunKeys = buildKeys<{
    list: ListPipelineRunsInput;
}>(['plugins', 'pipeline-runs']);

export const PLUGIN_QUERY_KEYS = {
    all: pluginBaseKeys.all,
    byId: pluginBaseKeys.byId,
    pluginById: pluginBaseKeys.pluginById,
    catalog: catalogKeys.prefix,
    catalogList: catalogKeys.list,
    teamClustersList: teamClusterKeys.list,
    registrySearchList: registrySearchKeys.list,
    pipelineRuns: pipelineRunKeys.prefix,
    pipelineRunsList: pipelineRunKeys.list
};

const buildPluginByIdQueryOptions = (params: GetPluginInput) => {
    const accessState = useCanvasAccessStore.getState();
    const dataAccess = buildCanvasDataAccess({
        ...DEFAULT_CANVAS_ACCESS_STATE,
        mode: accessState.mode
    });
    const trajectoryId = accessState.trajectoryId ?? '';
    return {
        queryKey: withAccessMode(accessState.mode, PLUGIN_QUERY_KEYS.pluginById(params)),
        queryFn: () => dataAccess.getPluginById({
            trajectoryId,
            pluginId: params.pluginId
        })
    };
};

export const fetchPluginById = (
    params: GetPluginInput,
    options?: { staleTime?: number }
) => {
    return queryClient.fetchQuery<Plugin>({
        ...buildPluginByIdQueryOptions(params),
        ...options
    });
};

export const usePluginsCatalogQuery = createQuery<GetPluginsInput, PaginatedResponse<Plugin>>(
    (params) => PLUGIN_QUERY_KEYS.catalogList(params),
    (params) => pluginService.getAll(params)
);

export const usePluginTeamClustersQuery = createQuery<ListPluginTeamClustersInput, ListPluginTeamClustersResponse>(
    (params) => PLUGIN_QUERY_KEYS.teamClustersList(params),
    (params) => pluginService.listTeamClusters(params)
);

export const useRegistrySearchQuery = createQuery<SearchRegistryInput, PageOf<RegistryPackageSummary>>(
    (params) => PLUGIN_QUERY_KEYS.registrySearchList(params),
    (params) => pluginService.searchRegistry(params)
);

// Readable's catalog is refreshed too: the marketplace and the canvas still read the plugins with react-query.
const invalidatePluginEntityQueries = () => Promise.all([
    batchInvalidateQueries([PLUGIN_QUERY_KEYS.catalog(), PLUGIN_QUERY_KEYS.all(), PLUGIN_QUERY_KEYS.byId()]),
    invalidate(pluginRoutes.list)
]);

export const useInstallRegistryPluginMutation = createMutation<Plugin, InstallRegistryPluginInput>(
    pluginService.installRegistryPlugin,
    async (plugin) => {
        syncPluginEntityCaches(plugin);
        await invalidatePluginEntityQueries();
    }
);

export const usePipelineRunsQuery = createQuery<ListPipelineRunsInput, PaginatedResponse<PipelineRun>>(
    (params) => PLUGIN_QUERY_KEYS.pipelineRunsList(params),
    (params) => pluginService.listPipelineRuns(params)
);

export const useExecutePipelineMutation = createMutation<ExecutePipelineResponse, ExecutePipelineParams>(
    pluginService.executePipeline,
    async () => {
        await batchInvalidateQueries([PLUGIN_QUERY_KEYS.pipelineRuns()]);
    }
);

export const useUpdatePipelineRunMutation = createMutation<PipelineRun, UpdatePipelineRunParams>(
    pluginService.updatePipelineRun,
    async () => {
        await batchInvalidateQueries([PLUGIN_QUERY_KEYS.pipelineRuns()]);
    }
);

export const useDeletePipelineRunMutation = createMutation<void, DeletePipelineRunParams>(
    pluginService.deletePipelineRun,
    async () => {
        await batchInvalidateQueries([PLUGIN_QUERY_KEYS.pipelineRuns()]);
    }
);
