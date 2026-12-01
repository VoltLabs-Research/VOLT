import { Route, Status } from '@pollium/readable/http/Controller';
import { Body, Header, Pagination, IdParam, Param, Query, UploadedFile, type Page } from '@pollium/readable/http/params';
import { Middleware } from '@pollium/readable/http/middleware';
import { AuthenticatedController } from '@pollium/readable/auth/guards';
import { CurrentUser } from '@pollium/readable/auth/params';
import { teamScoped } from '@modules/team/guards/team-scoped';
import { trajectoryOfTeam } from '@modules/trajectory/guards/trajectory-of-team';
import { Resource } from '@core/constants/resources';
import pluginCrudService, { PLUGIN_PAGE } from '@modules/plugin/services/plugin/PluginCrudService';
import pluginArchiveService from '@modules/plugin/services/plugin/PluginArchiveService';
import pluginBinaryStorageService from '@modules/plugin/services/plugin/PluginBinaryStorageService';
import pipelineExecutionPlanner from '@modules/plugin/services/plugin/PipelineExecutionPlanner';
import registryGateway, { REGISTRY_SEARCH_PAGE } from '@modules/plugin/services/plugin/RegistryGateway';
import workflowValidatorService from '@modules/plugin/services/plugin/WorkflowValidatorService';
import pluginExposureArtifactService from '@modules/plugin/services/exposure/PluginExposureArtifactService';
import pluginListingQueryService, { LISTING_PAGE } from '@modules/plugin/services/listing-row/PluginListingQueryService';
import analysisListingExportCatalogService from '@modules/plugin/services/listing-row/AnalysisListingExportCatalogService';
import listingRowsExportService from '@modules/plugin/services/listing-row/ListingRowsExportService';
import { getPipelineRunsByTrajectoryId, PIPELINE_RUN_PAGE } from '@modules/plugin/services/plugin/PipelineRunQueries';
import { deletePipelineRun, updatePipelineRun } from '@modules/plugin/services/plugin/PipelineRunCommands';
import { pluginRoutes } from '@volt/contracts/modules/plugin/routes';
import { NodeType, type PluginStatus } from '@volt/contracts/modules/plugin/enums';
import type { ExportType } from '@shared/persistence/persistence';
import type { UploadedFile as UploadedFileValue } from '@pollium/readable/http/params';
import type {
    CommitBinaryUploadInput,
    CreatePluginInput,
    ExecutePipelineInput,
    InstallRegistryPluginInput,
    UpdatePipelineRunInput,
    UpdatePluginInput,
    UploadBinaryInput,
    ValidateWorkflowInput
} from '@volt/contracts/modules/plugin/http';

// Output properties each node type exposes to workflow expressions, served to the editor.
const NODE_OUTPUT_PROPERTIES: Record<NodeType, string[]> = {
    [NodeType.MODIFIER]: ['pluginId', 'trajectory', 'analysis'],
    [NodeType.ARGUMENTS]: ['as_str', 'as_array', 'selectedTimesteps'],
    [NodeType.CONTEXT]: ['trajectory_dumps', 'count', 'trajectory'],
    [NodeType.FOREACH]: ['items', 'count', 'currentValue', 'currentValue.path', 'currentValue.frame', 'currentIndex', 'outputPath'],
    [NodeType.ENTRYPOINT]: ['results', 'successCount', 'failCount', 'stdout', 'stderr', 'exitCode', 'projectPath'],
    [NodeType.PLUGIN]: ['execution_result', 'execution_result.exposures', 'execution_result.exposures.items', 'execution_result.exposures.str_json'],
    [NodeType.EXPOSURE]: ['results', 'sample'],
    [NodeType.EXPORT]: ['results'],
    [NodeType.IF_STATEMENT]: ['result', 'branch'],
    [NodeType.SWITCH_STATEMENT]: ['expression', 'resolvedValue', 'matchedCaseId', 'matchedValue'],
    [NodeType.SWITCH_CASE]: ['value', 'defaultCase']
};

// A plugin archive carries its workflow and every binary it ships.
const IMPORT_MAX_FILE_SIZE = 100 * 1024 * 1024;

@Middleware(teamScoped(Resource.PLUGIN), trajectoryOfTeam)
export default class PluginController extends AuthenticatedController {
    @Route(pluginRoutes.getListingRowsByAnalysisId)
    getListingRowsByAnalysisId(
        @IdParam('teamId') teamId: string,
        @IdParam('analysisId') analysisId: string,
        @Pagination(LISTING_PAGE) page: Page
    ){
        return pluginListingQueryService.getListingRowsByAnalysisId({
 teamId, analysisId 
}, page);
    }

    @Route(pluginRoutes.exportListingRowsByAnalysisId)
    async exportListingRowsByAnalysisId(
        @IdParam('teamId') teamId: string,
        @IdParam('analysisId') analysisId: string
    ){
        return listingRowsExportService.present(
            await analysisListingExportCatalogService.buildExportPayload({
 teamId, analysisId 
})
        );
    }

    @Route(pluginRoutes.getSubListing)
    getSubListing(
        @IdParam('teamId') teamId: string,
        @IdParam('analysisId') analysisId: string,
        @Param('exposureId') exposureId: string,
        @Param('timestep') timestep: string,
        @Param('subListingName') subListingName: string,
        @Pagination(LISTING_PAGE) page: Page
    ){
        return pluginListingQueryService.getSubListing({
            teamId,
            analysisId,
            exposureId,
            timestep: Number(timestep),
            subListingName
        }, page);
    }

    @Route(pluginRoutes.exportPluginListingDocuments)
    exportPluginListingDocuments(
        @IdParam('teamId') teamId: string,
        @IdParam('pluginId') pluginId: string,
        @Query('exposureId') exposureId?: string,
        @Query('exposureName') exposureName?: string,
        @Query('trajectoryId') trajectoryId?: string,
        @Query('analysisId') analysisId?: string,
        @Query('format') format?: ExportType
    ){
        return pluginListingQueryService.exportPluginListingDocuments({
            teamId,
            pluginId,
            exposureId,
            exposureName,
            trajectoryId,
            analysisId,
            format
        });
    }

    @Route(pluginRoutes.getPluginListingDocuments)
    getPluginListingDocuments(
        @IdParam('teamId') teamId: string,
        @IdParam('pluginId') pluginId: string,
        @Pagination(LISTING_PAGE) page: Page,
        @Query('exposureId') exposureId?: string,
        @Query('exposureName') exposureName?: string,
        @Query('trajectoryId') trajectoryId?: string,
        @Query('analysisId') analysisId?: string
    ){
        return pluginListingQueryService.getPluginListingDocuments({
            teamId,
            pluginId,
            exposureId,
            exposureName,
            trajectoryId,
            analysisId
        }, page);
    }

    @Route(pluginRoutes.getPluginExposureGLB)
    getPluginExposureGLB(
        @IdParam('teamId') teamId: string,
        @IdParam('trajectoryId') trajectoryId: string,
        @IdParam('analysisId') analysisId: string,
        @Param('exposureId') exposureId: string,
        @Param('timestep') timestep: string,
        @Header('accept-encoding') acceptEncoding?: string
    ){
        return pluginExposureArtifactService.getExposureGLB({
            teamId,
            trajectoryId,
            analysisId,
            exposureId,
            timestep,
            acceptEncoding
        });
    }

    @Route(pluginRoutes.getPluginExposurePanels)
    getPluginExposurePanels(
        @IdParam('teamId') teamId: string,
        @IdParam('analysisId') analysisId: string,
        @Param('timestep') timestep: string
    ){
        return pluginExposureArtifactService.getExposurePanels({
            teamId,
            analysisId,
            timestep: Number(timestep)
        });
    }

    @Route(pluginRoutes.getPluginExposureChart)
    getPluginExposureChart(
        @IdParam('teamId') teamId: string,
        @IdParam('artifactId') artifactId: string
    ){
        return pluginExposureArtifactService.getExposureChart({
 teamId, artifactId 
});
    }

    @Route(pluginRoutes.getPluginExposureExport)
    getPluginExposureExport(
        @IdParam('teamId') teamId: string,
        @IdParam('analysisId') analysisId: string
    ){
        return pluginExposureArtifactService.getExposureExport({
 teamId, analysisId 
});
    }

    @Route(pluginRoutes.getNodeTypesSchema)
    getNodeTypesSchema(){
        return { nodeTypes: NODE_OUTPUT_PROPERTIES };
    }

    @Route(pluginRoutes.validateWorkflow)
    validateWorkflow(@Body() input: ValidateWorkflowInput){
        return workflowValidatorService.validateWorkflow(input);
    }

    @Route(pluginRoutes.exportPlugin)
    exportPlugin(
        @IdParam('teamId') teamId: string,
        @IdParam('pluginId') pluginId: string
    ){
        return pluginArchiveService.exportPlugin(pluginId, teamId);
    }

    @Route(pluginRoutes.importPlugin)
    @Status(201)
    importPlugin(
        @IdParam('teamId') teamId: string,
        @UploadedFile({
 field: 'file', maxBytes: IMPORT_MAX_FILE_SIZE 
}) file: UploadedFileValue
    ){
        return pluginArchiveService.importPlugin(file.buffer, teamId);
    }

    @Route(pluginRoutes.searchRegistry)
    searchRegistry(
        @Pagination(REGISTRY_SEARCH_PAGE) page: Page,
        @Query('q') q?: string
    ){
        return registryGateway.search(q, page);
    }

    @Route(pluginRoutes.installRegistry)
    @Status(201)
    installRegistry(
        @IdParam('teamId') teamId: string,
        @Body() input: InstallRegistryPluginInput
    ){
        return pluginArchiveService.installFromRegistry({
            teamId,
            name: input.name,
            version: input.version
        });
    }

    @Route(pluginRoutes.list)
    listPlugins(
        @IdParam('teamId') teamId: string,
        @Pagination(PLUGIN_PAGE) page: Page,
        @Query('status') status?: PluginStatus
    ){
        return pluginCrudService.listPlugins({
 teamId, status 
}, page);
    }

    @Route(pluginRoutes.create)
    @Status(201)
    create(
        @IdParam('teamId') teamId: string,
        @Body() input: CreatePluginInput
    ){
        return pluginCrudService.createPlugin(input.workflow, teamId);
    }

    @Route(pluginRoutes.commitBinaryUpload)
    commitBinaryUpload(
        @IdParam('teamId') teamId: string,
        @IdParam('pluginId') pluginId: string,
        @Body() input: CommitBinaryUploadInput
    ){
        return pluginBinaryStorageService.commitUpload({
            ...input,
            teamId,
            pluginId
        });
    }

    @Route(pluginRoutes.downloadBinary)
    downloadBinary(
        @IdParam('teamId') teamId: string,
        @IdParam('pluginId') pluginId: string
    ){
        return pluginBinaryStorageService.downloadBinary(pluginId, teamId);
    }

    @Route(pluginRoutes.uploadBinary)
    uploadBinary(
        @IdParam('teamId') teamId: string,
        @IdParam('pluginId') pluginId: string,
        @CurrentUser() userId: string,
        @Body() input: UploadBinaryInput
    ){
        return pluginBinaryStorageService.createUploadTarget({
            ...input,
            teamId,
            pluginId,
            userId
        });
    }

    @Route(pluginRoutes.removeBinary)
    async deleteBinary(
        @IdParam('teamId') teamId: string,
        @IdParam('pluginId') pluginId: string
    ): Promise<void>{
        await pluginBinaryStorageService.deleteBinary(pluginId, teamId);
    }

    @Route(pluginRoutes.clone)
    @Status(201)
    clone(
        @IdParam('teamId') teamId: string,
        @IdParam('pluginId') pluginId: string
    ){
        return pluginCrudService.clonePlugin(pluginId, teamId);
    }

    @Route(pluginRoutes.get)
    getPluginById(
        @IdParam('teamId') teamId: string,
        @IdParam('pluginId') pluginId: string
    ){
        return pluginCrudService.getPluginById(pluginId, teamId);
    }

    @Route(pluginRoutes.update)
    updatePluginById(
        @IdParam('teamId') teamId: string,
        @IdParam('pluginId') pluginId: string,
        @Body() input: UpdatePluginInput
    ){
        return pluginCrudService.updatePluginById({
            teamId,
            pluginId,
            workflow: input.workflow,
            status: input.status
        });
    }

    @Route(pluginRoutes.remove)
    async deleteById(
        @IdParam('teamId') teamId: string,
        @IdParam('pluginId') pluginId: string
    ): Promise<void>{
        await pluginCrudService.deletePluginById(pluginId, teamId);
    }

    @Route(pluginRoutes.listPipelineRuns)
    listPipelineRuns(
        @IdParam('teamId') teamId: string,
        @IdParam('trajectoryId') trajectoryId: string,
        @Pagination(PIPELINE_RUN_PAGE) page: Page
    ){
        return getPipelineRunsByTrajectoryId({
 teamId, trajectoryId 
}, page);
    }

    @Route(pluginRoutes.updatePipelineRun)
    updatePipelineRun(
        @IdParam('teamId') teamId: string,
        @IdParam('pipelineRunId') pipelineRunId: string,
        @Body() input: UpdatePipelineRunInput
    ){
        return updatePipelineRun({
            teamId,
            pipelineRunId,
            name: input.name
        });
    }

    @Route(pluginRoutes.deletePipelineRun)
    async deletePipelineRun(
        @IdParam('teamId') teamId: string,
        @IdParam('pipelineRunId') pipelineRunId: string,
        @CurrentUser() userId: string
    ): Promise<void>{
        await deletePipelineRun({
            teamId,
            pipelineRunId,
            userId
        });
    }

    @Route(pluginRoutes.executePipeline)
    executePipeline(
        @IdParam('teamId') teamId: string,
        @IdParam('trajectoryId') trajectoryId: string,
        @CurrentUser() userId: string,
        @Body() input: ExecutePipelineInput
    ){
        return pipelineExecutionPlanner.executePipeline({
            ...input,
            teamId,
            trajectoryId,
            userId
        });
    }
}
