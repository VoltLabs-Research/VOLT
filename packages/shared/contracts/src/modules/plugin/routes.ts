import { get, post, patch, del } from '@pollium/readable-contracts/routing';
import type { PageOf } from '@pollium/readable-contracts/http';
import type {
    ValidateWorkflowInput,
    CreatePluginInput,
    UpdatePluginInput,
    InstallRegistryPluginInput,
    UploadBinaryInput,
    CommitBinaryUploadInput,
    ExecutePipelineInput,
    UpdatePipelineRunInput,
    PluginListingQuery,
    PluginListingExportQuery,
    RegistrySearchQuery
} from './http';
import type {
    Plugin,
    CreatePluginResponse,
    ClonePluginResponse,
    GetNodeTypesSchemaResponse,
    ValidateWorkflowResponse,
    BinaryUploadResult,
    BinaryUploadTarget,
    ExecutePipelineResponse
} from './plugin';
import type { PipelineRun } from './pipeline-run';
import type { GetPluginExposurePanelsResponse } from './panel';
import type { RegistryPackageSummary } from './registry';
import type {
    ListingRowData,
    ListingRowByAnalysisData,
    PluginListingMeta,
    SubListingRowData,
    SubListingMeta
} from './listing';

export const pluginRoutes = {
    
    getListingRowsByAnalysisId: get<PageOf<ListingRowByAnalysisData>>('/api/teams/:teamId/plugins/listings/analyses/:analysisId'),
    exportListingRowsByAnalysisId: get<void>('/api/teams/:teamId/plugins/listings/analyses/:analysisId/export'),
    getSubListing: get<PageOf<SubListingRowData, SubListingMeta>>('/api/teams/:teamId/plugins/listings/analyses/:analysisId/sub-listings/:exposureId/:timestep/:subListingName'),
    exportPluginListingDocuments: get<void, PluginListingExportQuery>('/api/teams/:teamId/plugins/:pluginId/listings/export'),
    getPluginListingDocuments: get<PageOf<ListingRowData, PluginListingMeta>, PluginListingQuery>('/api/teams/:teamId/plugins/:pluginId/listings'),

    
    getPluginExposureGLB: get<void>('/api/teams/:teamId/plugins/exposures/:trajectoryId/:analysisId/:exposureId/:timestep/glb'),
    getPluginExposureChart: get<void>('/api/teams/:teamId/plugins/exposures/artifacts/:artifactId/chart'),
    getPluginExposureExport: get<void>('/api/teams/:teamId/plugins/exposures/analyses/:analysisId/export'),
    getPluginExposurePanels: get<GetPluginExposurePanelsResponse>('/api/teams/:teamId/plugins/exposures/analyses/:analysisId/panels/:timestep'),

    
    getNodeTypesSchema: get<GetNodeTypesSchemaResponse>('/api/teams/:teamId/plugins/node-types/schema'),
    validateWorkflow: post<ValidateWorkflowInput, ValidateWorkflowResponse>('/api/teams/:teamId/plugins/workflow-validations'),
    exportPlugin: get<void>('/api/teams/:teamId/plugins/:pluginId/export'),
    importPlugin: post<never, Plugin>('/api/teams/:teamId/plugins/imports'),
    searchRegistry: get<PageOf<RegistryPackageSummary>, RegistrySearchQuery>('/api/teams/:teamId/plugins/registry/search'),
    installRegistry: post<InstallRegistryPluginInput, Plugin>('/api/teams/:teamId/plugins/registry/installations'),
    list: get<PageOf<Plugin>>('/api/teams/:teamId/plugins'),
    create: post<CreatePluginInput, CreatePluginResponse>('/api/teams/:teamId/plugins'),
    commitBinaryUpload: post<CommitBinaryUploadInput, BinaryUploadResult>('/api/teams/:teamId/plugins/:pluginId/binary/commits'),
    downloadBinary: get<void>('/api/teams/:teamId/plugins/:pluginId/binary'),
    uploadBinary: patch<UploadBinaryInput, BinaryUploadTarget>('/api/teams/:teamId/plugins/:pluginId/binary'),
    removeBinary: del('/api/teams/:teamId/plugins/:pluginId/binary'),
    clone: post<void, ClonePluginResponse>('/api/teams/:teamId/plugins/:pluginId/clones'),
    get: get<Plugin>('/api/teams/:teamId/plugins/:pluginId'),
    update: patch<UpdatePluginInput, Plugin>('/api/teams/:teamId/plugins/:pluginId'),
    remove: del('/api/teams/:teamId/plugins/:pluginId'),
    listPipelineRuns: get<PageOf<PipelineRun>>('/api/teams/:teamId/plugins/trajectories/:trajectoryId/pipeline-runs'),
    updatePipelineRun: patch<UpdatePipelineRunInput, PipelineRun>('/api/teams/:teamId/plugins/trajectories/:trajectoryId/pipeline-runs/:pipelineRunId'),
    deletePipelineRun: del('/api/teams/:teamId/plugins/trajectories/:trajectoryId/pipeline-runs/:pipelineRunId'),
    executePipeline: post<ExecutePipelineInput, ExecutePipelineResponse>('/api/teams/:teamId/plugins/trajectories/:trajectoryId/pipeline-executions')
} as const;
