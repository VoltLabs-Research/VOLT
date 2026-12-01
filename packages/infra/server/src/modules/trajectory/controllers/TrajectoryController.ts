import { Route, Status } from '@pollium/readable/http/Controller';
import { Body, Header, Pagination, IdParam, Param, Query, Reply, type Page } from '@pollium/readable/http/params';
import { Middleware } from '@pollium/readable/http/middleware';
import { download } from '@pollium/readable/http/download';
import { AuthenticatedController } from '@pollium/readable/auth/guards';
import { CurrentUser } from '@pollium/readable/auth/params';
import { teamScoped } from '@modules/team/guards/team-scoped';
import { trajectoryOfTeam } from '@modules/trajectory/guards/trajectory-of-team';
import { Resource } from '@core/constants/resources';
import {
    atomsBinaryResponse,
    immutableStreamResponse,
    previewResponse,
    readAtomsRequest,
    type AtomsQuery
} from '@modules/trajectory/services/trajectory/trajectory-responses';
import trajectoryUploadSessionService from '@modules/trajectory/services/trajectory/TrajectoryUploadSessionService';
import trajectoryCatalogService, { TRAJECTORY_FOLDER_PAGE, TRAJECTORY_PAGE } from '@modules/trajectory/services/trajectory/TrajectoryCatalogService';
import teamMetricsQueryService from '@modules/trajectory/services/trajectory/TeamMetricsQueryService';
import { getTrajectoryPreview } from '@modules/trajectory/services/trajectory/TrajectoryPreviewService';
import { cloneTrajectory } from '@modules/trajectory/services/trajectory/TrajectoryCloneService';
import trajectoryDownloadService from '@modules/trajectory/services/trajectory/TrajectoryDownloadService';
import { getTrajectoryAtoms } from '@modules/trajectory/services/trajectory/TrajectoryAtomsService';
import sceneArtifactQueryService, { SCENE_ARTIFACT_PAGE } from '@modules/trajectory/services/trajectory/SceneArtifactQueryService';
import colorCodingService from '@modules/trajectory/services/color-coding/ColorCodingService';
import particleFilterService from '@modules/trajectory/services/particle-filter/ParticleFilterService';
import exposureOctreeService from '@modules/trajectory/services/exposure-octree/ExposureOctreeService';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import type { FastifyReply } from 'fastify';
import type { SceneArtifactSourceType } from '@volt/contracts/modules/trajectory/domain';
import type {
    ApplyParticleFilterActionInput,
    CloneTrajectoryInput,
    CreateColoredModelInput,
    CreateTrajectoryFolderInput,
    CreateTrajectoryUploadSessionInput,
    MoveTrajectoryInput,
    UpdateTrajectoryFolderInput,
    UpdateTrajectoryInput
} from '@volt/contracts/modules/trajectory/http';
import type {
    GetFilteredModelStreamInput,
    PreviewParticleFilterInput
} from '@modules/trajectory/services/TrajectoryServiceTypes';

// What the exposure-scoped reads take from the query; the trajectory always comes from the path.
interface ExposureQuery {
    timestep: string;
    analysisId?: string;
    exposureId?: string;
}

interface ParticleFilterQuery extends ExposureQuery {
    combinator: PreviewParticleFilterInput['combinator'];
    // JSON, as the viewer writes it into the URL.
    conditions?: string;
    action?: string;
}

const optionalNumber = (value: string | undefined): number | undefined => {
    if (value === undefined || value.trim() === '') return undefined;

    const numeric = Number(value);
    return Number.isNaN(numeric) ? undefined : numeric;
};

const exposureScope = (trajectoryId: string, query: ExposureQuery) => ({
    trajectoryId,
    timestep: query.timestep,
    analysisId: query.analysisId,
    exposureId: query.exposureId
});

// The service parses the conditions itself, from the JSON string or from a body's list.
const particleFilterInput = (trajectoryId: string, query: ParticleFilterQuery): GetFilteredModelStreamInput => ({
    trajectoryId,
    timestep: query.timestep,
    analysisId: query.analysisId,
    combinator: query.combinator,
    conditions: query.conditions as unknown as PreviewParticleFilterInput['conditions'],
    action: query.action
});

@Middleware(teamScoped(Resource.TRAJECTORY), trajectoryOfTeam)
export default class TrajectoryController extends AuthenticatedController {
    @Route(trajectoryRoutes.listSamples)
    listSamples(){
        return trajectoryDownloadService.listSamples();
    }

    @Route(trajectoryRoutes.downloadSamples)
    async downloadSamples(@Param('filename') filename: string){
        const output = await trajectoryDownloadService.downloadSamples({ filename });

        return download(output.stream, {
            filename: output.filename,
            contentType: 'application/zip'
        });
    }

    @Route(trajectoryRoutes.listTeamSceneArtifacts)
    listTeamSceneArtifacts(
        @IdParam('teamId') teamId: string,
        @Pagination(SCENE_ARTIFACT_PAGE) page: Page,
        @Query('sourceType') sourceType?: SceneArtifactSourceType,
        @Query('analysisId') analysisId?: string,
        @Query('timestep') timestep?: string
    ){
        return sceneArtifactQueryService.listByTeam({
            teamId,
            sourceType,
            analysisId,
            timestep: optionalNumber(timestep)
        }, page);
    }

    @Route(trajectoryRoutes.createUploadSession)
    @Status(201)
    createUploadSession(
        @IdParam('teamId') teamId: string,
        @CurrentUser() userId: string,
        @Body() input: CreateTrajectoryUploadSessionInput
    ){
        return trajectoryUploadSessionService.create({
            ...input,
            teamId,
            userId
        });
    }

    @Route(trajectoryRoutes.commitUploadSession)
    commitUploadSession(
        @IdParam('teamId') teamId: string,
        @IdParam('uploadSessionId') uploadSessionId: string,
        @CurrentUser() userId: string
    ){
        return trajectoryUploadSessionService.commit({
            teamId,
            userId,
            uploadSessionId
        });
    }

    @Route(trajectoryRoutes.cancelUploadSession)
    async cancelUploadSession(
        @IdParam('teamId') teamId: string,
        @IdParam('uploadSessionId') uploadSessionId: string,
        @CurrentUser() userId: string
    ): Promise<void>{
        await trajectoryUploadSessionService.cancel({
            teamId,
            userId,
            uploadSessionId
        });
    }

    @Route(trajectoryRoutes.list)
    getByTeamId(
        @IdParam('teamId') teamId: string,
        @Pagination(TRAJECTORY_PAGE) page: Page,
        @Query('folderId') folderId?: string,
        @Query('search') search?: string
    ){
        return trajectoryCatalogService.getByTeamId({
            teamId,
            folderId,
            search
        }, page);
    }

    @Route(trajectoryRoutes.clone)
    @Status(202)
    cloneTrajectory(
        @IdParam('teamId') teamId: string,
        @CurrentUser() userId: string,
        @Body() input: CloneTrajectoryInput
    ){
        return cloneTrajectory({
            sourceTrajectoryId: input.sourceTrajectoryId,
            targetClusterId: input.targetClusterId,
            teamId,
            userId
        });
    }

    @Route(trajectoryRoutes.listFolders)
    listFolders(
        @IdParam('teamId') teamId: string,
        @Pagination(TRAJECTORY_FOLDER_PAGE) page: Page,
        @Query('parentId') parentId?: string
    ){
        return trajectoryCatalogService.listFolders(teamId, { parentId }, page);
    }

    @Route(trajectoryRoutes.getFolder)
    getFolder(
        @IdParam('teamId') teamId: string,
        @IdParam('folderId') folderId: string
    ){
        return trajectoryCatalogService.getFolder(teamId, folderId);
    }

    @Route(trajectoryRoutes.createFolder)
    @Status(201)
    createFolder(
        @IdParam('teamId') teamId: string,
        @CurrentUser() userId: string,
        @Body() input: CreateTrajectoryFolderInput
    ){
        return trajectoryCatalogService.createFolder(teamId, userId, input);
    }

    @Route(trajectoryRoutes.updateFolder)
    updateFolder(
        @IdParam('teamId') teamId: string,
        @IdParam('folderId') folderId: string,
        @Body() input: UpdateTrajectoryFolderInput
    ){
        return trajectoryCatalogService.updateFolder(teamId, folderId, input.title);
    }

    @Route(trajectoryRoutes.removeFolder)
    async removeFolder(
        @IdParam('teamId') teamId: string,
        @IdParam('folderId') folderId: string
    ): Promise<void>{
        await trajectoryCatalogService.deleteFolder(teamId, folderId);
    }

    @Route(trajectoryRoutes.getMetrics)
    getMetrics(
        @IdParam('teamId') teamId: string,
        @Query('days') days?: string,
        @Query('bucket') bucket?: string
    ){
        return teamMetricsQueryService.getTeamMetrics({
            teamId,
            days: optionalNumber(days),
            bucket
        });
    }

    @Route(trajectoryRoutes.getPreview)
    async getPreview(
        @IdParam('trajectoryId') trajectoryId: string,
        @Header('if-none-match') ifNoneMatch: string | undefined,
        @Reply() reply: FastifyReply
    ){
        return previewResponse(await getTrajectoryPreview(trajectoryId), ifNoneMatch, reply);
    }

    @Route(trajectoryRoutes.downloadAnalyses)
    downloadTrajectoryAnalyses(
        @IdParam('teamId') teamId: string,
        @IdParam('trajectoryId') trajectoryId: string,
        @Query('name') name?: string
    ){
        return trajectoryDownloadService.downloadTrajectoryAnalyses({
            teamId,
            trajectoryId,
            name
        });
    }

    @Route(trajectoryRoutes.download)
    downloadTrajectory(
        @IdParam('teamId') teamId: string,
        @IdParam('trajectoryId') trajectoryId: string,
        @CurrentUser() userId: string,
        @Query('name') name?: string,
        @Query('archive') archive?: string,
        @Query('timestep') timestep?: string
    ){
        return trajectoryDownloadService.downloadTrajectory({
            teamId,
            trajectoryId,
            userId,
            name,
            archive: archive === 'true',
            timestep
        });
    }

    @Route(trajectoryRoutes.getAtoms)
    async getAtomsBinary(
        @IdParam('trajectoryId') trajectoryId: string,
        @Param('timestep') timestep: string,
        @Query() query: AtomsQuery
    ){
        return atomsBinaryResponse(await getTrajectoryAtoms({
            trajectoryId,
            ...readAtomsRequest(timestep, query)
        }));
    }

    @Route(trajectoryRoutes.getSceneArtifacts)
    getSceneArtifacts(
        @IdParam('trajectoryId') trajectoryId: string,
        @Pagination(SCENE_ARTIFACT_PAGE) page: Page,
        @Query('sourceType') sourceType?: SceneArtifactSourceType,
        @Query('analysisId') analysisId?: string,
        @Query('projection') projection?: 'raw' | 'renderable-exposures',
        @Query('timestep') timestep?: string
    ){
        return sceneArtifactQueryService.listByTrajectory({
            trajectoryId,
            sourceType,
            analysisId,
            projection,
            timestep: optionalNumber(timestep)
        }, page);
    }

    @Route(trajectoryRoutes.move)
    async move(
        @IdParam('teamId') teamId: string,
        @IdParam('trajectoryId') trajectoryId: string,
        @Body() input: MoveTrajectoryInput
    ): Promise<void>{
        await trajectoryCatalogService.move({
            folderId: input.folderId,
            teamId,
            trajectoryId
        });
    }

    @Route(trajectoryRoutes.get)
    getById(
        @IdParam('teamId') teamId: string,
        @IdParam('trajectoryId') trajectoryId: string
    ){
        return trajectoryCatalogService.getById(trajectoryId, teamId);
    }

    @Route(trajectoryRoutes.update)
    updateById(
        @IdParam('teamId') teamId: string,
        @IdParam('trajectoryId') trajectoryId: string,
        @Body() input: UpdateTrajectoryInput
    ){
        return trajectoryCatalogService.updateById({
            name: input.name,
            isPublic: input.isPublic,
            teamId,
            trajectoryId
        });
    }

    @Route(trajectoryRoutes.remove)
    async deleteById(
        @IdParam('teamId') teamId: string,
        @IdParam('trajectoryId') trajectoryId: string,
        @CurrentUser() userId: string
    ): Promise<void>{
        await trajectoryCatalogService.deleteById({
            teamId,
            trajectoryId,
            userId
        });
    }

    @Route(trajectoryRoutes.colorCodingProperties)
    colorCodingGetProperties(
        @IdParam('trajectoryId') trajectoryId: string,
        @Query() query: ExposureQuery
    ){
        return colorCodingService.getProperties(exposureScope(trajectoryId, query));
    }

    @Route(trajectoryRoutes.colorCodingStats)
    colorCodingGetStats(
        @IdParam('trajectoryId') trajectoryId: string,
        @Query() query: ExposureQuery & { property: string; type: string }
    ){
        return colorCodingService.getStats({
            ...exposureScope(trajectoryId, query),
            property: query.property,
            type: query.type
        });
    }

    @Route(trajectoryRoutes.colorCodingModel)
    async colorCodingGet(
        @IdParam('trajectoryId') trajectoryId: string,
        @Query() query: ExposureQuery & { property: string; startValue: string; endValue: string; gradient: string }
    ){
        const output = await colorCodingService.getModelStreamResponse({
            ...exposureScope(trajectoryId, query),
            property: query.property,
            startValue: Number(query.startValue),
            endValue: Number(query.endValue),
            gradient: query.gradient
        });

        return immutableStreamResponse(output.stream);
    }

    @Route(trajectoryRoutes.colorCodingCreate)
    async colorCodingCreate(
        @IdParam('trajectoryId') trajectoryId: string,
        @Body() input: CreateColoredModelInput
    ): Promise<void>{
        await colorCodingService.createColoredModel({
            ...input,
            trajectoryId
        });
    }

    @Route(trajectoryRoutes.particleFilterProperties)
    particleFilterGetProperties(
        @IdParam('trajectoryId') trajectoryId: string,
        @Query() query: ExposureQuery
    ){
        return particleFilterService.getProperties(exposureScope(trajectoryId, query));
    }

    @Route(trajectoryRoutes.particleFilterPreview)
    particleFilterPreview(
        @IdParam('trajectoryId') trajectoryId: string,
        @Query() query: ParticleFilterQuery
    ){
        return particleFilterService.preview(particleFilterInput(trajectoryId, query));
    }

    @Route(trajectoryRoutes.particleFilterUniqueValues)
    particleFilterGetUniqueValues(
        @IdParam('trajectoryId') trajectoryId: string,
        @Query() query: ExposureQuery & { property: string; maxValues?: string }
    ){
        return particleFilterService.getUniqueValues({
            ...exposureScope(trajectoryId, query),
            property: query.property,
            maxValues: optionalNumber(query.maxValues)
        });
    }

    @Route(trajectoryRoutes.particleFilterModel)
    async particleFilterGet(
        @IdParam('trajectoryId') trajectoryId: string,
        @Query() query: ParticleFilterQuery
    ){
        const output = await particleFilterService.getModelStreamResponse(particleFilterInput(trajectoryId, query));

        return immutableStreamResponse(output.stream);
    }

    @Route(trajectoryRoutes.particleFilterApply)
    particleFilterApplyAction(
        @IdParam('trajectoryId') trajectoryId: string,
        @Body() input: ApplyParticleFilterActionInput
    ){
        return particleFilterService.applyAction({
            ...input,
            trajectoryId
        });
    }

    @Route(trajectoryRoutes.lodOctreeMetadata)
    async lodGetOctreeMetadata(
        @IdParam('trajectoryId') trajectoryId: string,
        @IdParam('analysisId') analysisId: string,
        @Param('exposureId') exposureId: string,
        @Query('timestep') timestep: string
    ){
        const output = await exposureOctreeService.getOctreeMetadataStreamResponse({
            trajectoryId,
            analysisId,
            exposureId,
            timestep
        });

        return immutableStreamResponse(output.stream);
    }
}
