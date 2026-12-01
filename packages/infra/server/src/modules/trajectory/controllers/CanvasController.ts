import BaseController, { Route } from '@pollium/readable/http/Controller';
import { Header, Pagination, IdParam, Param, Query, Reply, type Page } from '@pollium/readable/http/params';
import { Middleware } from '@pollium/readable/http/middleware';
import { OptionalAuthenticatedRoute } from '@pollium/readable/auth/guards';
import { CurrentPrincipal } from '@pollium/readable/auth/params';
import publicCanvasService from '@modules/trajectory/services/PublicCanvasService';
import { SCENE_ARTIFACT_PAGE } from '@modules/trajectory/services/trajectory/SceneArtifactQueryService';
import { ANALYSIS_LIST_PAGE } from '@modules/trajectory/services/trajectory/TrajectoryQueries';
import { LISTING_PAGE } from '@modules/plugin/services/listing-row/PluginListingQueryService';
import {
    atomsBinaryResponse,
    previewResponse,
    readAtomsRequest
} from '@modules/trajectory/services/trajectory/trajectory-responses';
import { AuthenticationType } from '@shared/contracts/types/Principal';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import type { Principal } from '@pollium/readable/auth/sessions';
import type { FastifyReply } from 'fastify';
import type { CanvasPluginListingQuery } from '@volt/contracts/modules/plugin/http';
import type { SimulationCellFrameQuery } from '@volt/contracts/modules/simulation-cell/http';
import type {
    AtomsQuery,
    ColorCodingModelQuery,
    ColorCodingStatsQuery,
    ExposureQuery,
    ParticleFilterQuery,
    ParticleFilterUniqueValuesQuery,
    SceneArtifactListQuery
} from '@volt/contracts/modules/trajectory/http';
import type { PreviewParticleFilterInput } from '@modules/trajectory/services/TrajectoryServiceTypes';

// Only a signed-in user is a viewer the canvas can check team membership for; a guest, or a secret
// key, reads what is public.
const viewerOf = (principal: Principal | undefined): string | undefined =>
    principal?.authType === AuthenticationType.User ? principal.userId : undefined;

// The services take the frame as written in a path; the conditions are parsed by the service.
const exposureScope = (trajectoryId: string, userId: string | undefined, query: ExposureQuery) => ({
    trajectoryId,
    userId,
    timestep: String(query.timestep),
    analysisId: query.analysisId,
    exposureId: query.exposureId
});

const particleFilterInput = (trajectoryId: string, userId: string | undefined, query: ParticleFilterQuery) => ({
    trajectoryId,
    userId,
    timestep: String(query.timestep),
    analysisId: query.analysisId,
    combinator: query.combinator,
    conditions: query.conditions as unknown as PreviewParticleFilterInput['conditions'],
    action: query.action
});

// The read-only canvas: public trajectories for anyone, a team's own for its members.
@Middleware(OptionalAuthenticatedRoute)
export default class CanvasController extends BaseController {
    @Route(trajectoryRoutes.canvasBootstrap)
    canvasBootstrap(
        @IdParam('trajectoryId') trajectoryId: string,
        @CurrentPrincipal() principal?: Principal
    ){
        return publicCanvasService.bootstrap({
 trajectoryId, userId: viewerOf(principal) 
});
    }

    @Route(trajectoryRoutes.canvasTrajectory)
    canvasTrajectory(
        @IdParam('trajectoryId') trajectoryId: string,
        @CurrentPrincipal() principal?: Principal
    ){
        return publicCanvasService.trajectory({
 trajectoryId, userId: viewerOf(principal) 
});
    }

    @Route(trajectoryRoutes.canvasPreview)
    async canvasPreview(
        @IdParam('trajectoryId') trajectoryId: string,
        @Header('if-none-match') ifNoneMatch: string | undefined,
        @Reply() reply: FastifyReply,
        @CurrentPrincipal() principal?: Principal
    ){
        const preview = await publicCanvasService.preview({
 trajectoryId, userId: viewerOf(principal) 
});

        return previewResponse(preview, ifNoneMatch, reply);
    }

    @Route(trajectoryRoutes.canvasAnalyses)
    canvasAnalyses(
        @IdParam('trajectoryId') trajectoryId: string,
        @Pagination(ANALYSIS_LIST_PAGE) page: Page,
        @CurrentPrincipal() principal?: Principal
    ){
        return publicCanvasService.listAnalyses({
 trajectoryId, userId: viewerOf(principal) 
}, page);
    }

    @Route(trajectoryRoutes.canvasDump)
    canvasDump(
        @IdParam('trajectoryId') trajectoryId: string,
        @Param('timestep') timestep: string,
        @CurrentPrincipal() principal?: Principal
    ){
        return publicCanvasService.dump({
 trajectoryId, timestep, userId: viewerOf(principal) 
});
    }

    @Route(trajectoryRoutes.canvasGlb)
    canvasGlb(
        @IdParam('trajectoryId') trajectoryId: string,
        @Param('timestep') timestep: string,
        @CurrentPrincipal() principal?: Principal
    ){
        return publicCanvasService.glb({
            trajectoryId,
            timestep,
            userId: viewerOf(principal)
        });
    }

    @Route(trajectoryRoutes.canvasAtoms)
    async canvasAtomsBinary(
        @IdParam('trajectoryId') trajectoryId: string,
        @Param('timestep') timestep: string,
        @Query() query: AtomsQuery,
        @CurrentPrincipal() principal?: Principal
    ){
        return atomsBinaryResponse(await publicCanvasService.atoms({
            trajectoryId,
            userId: viewerOf(principal),
            ...readAtomsRequest(timestep, query)
        }));
    }

    @Route(trajectoryRoutes.canvasSimulationCell)
    canvasSimulationCell(
        @IdParam('trajectoryId') trajectoryId: string,
        @Query() query: SimulationCellFrameQuery,
        @CurrentPrincipal() principal?: Principal
    ){
        return publicCanvasService.simulationCell({
            trajectoryId,
            timestep: query.timestep,
            userId: viewerOf(principal)
        });
    }

    @Route(trajectoryRoutes.canvasSceneArtifacts)
    canvasSceneArtifacts(
        @IdParam('trajectoryId') trajectoryId: string,
        @Pagination(SCENE_ARTIFACT_PAGE) page: Page,
        @Query() query: SceneArtifactListQuery,
        @CurrentPrincipal() principal?: Principal
    ){
        return publicCanvasService.listSceneArtifacts({
            trajectoryId,
            sourceType: query.sourceType,
            analysisId: query.analysisId,
            projection: query.projection,
            timestep: query.timestep,
            userId: viewerOf(principal)
        }, page);
    }

    @Route(trajectoryRoutes.canvasColorCodingProperties)
    canvasColorCodingProperties(
        @IdParam('trajectoryId') trajectoryId: string,
        @Query() query: ExposureQuery,
        @CurrentPrincipal() principal?: Principal
    ){
        return publicCanvasService.colorCodingProperties(exposureScope(trajectoryId, viewerOf(principal), query));
    }

    @Route(trajectoryRoutes.canvasColorCodingStats)
    canvasColorCodingStats(
        @IdParam('trajectoryId') trajectoryId: string,
        @Query() query: ColorCodingStatsQuery,
        @CurrentPrincipal() principal?: Principal
    ){
        return publicCanvasService.colorCodingStats({
            ...exposureScope(trajectoryId, viewerOf(principal), query),
            property: query.property,
            type: query.type
        });
    }

    @Route(trajectoryRoutes.canvasColorCodingModel)
    canvasColorCodingModel(
        @IdParam('trajectoryId') trajectoryId: string,
        @Query() query: ColorCodingModelQuery,
        @CurrentPrincipal() principal?: Principal
    ){
        return publicCanvasService.coloredModelStream({
            ...exposureScope(trajectoryId, viewerOf(principal), query),
            property: query.property,
            startValue: query.startValue,
            endValue: query.endValue,
            gradient: query.gradient
        });
    }

    @Route(trajectoryRoutes.canvasParticleFilterProperties)
    canvasParticleFilterProperties(
        @IdParam('trajectoryId') trajectoryId: string,
        @Query() query: ExposureQuery,
        @CurrentPrincipal() principal?: Principal
    ){
        return publicCanvasService.particleFilterProperties(exposureScope(trajectoryId, viewerOf(principal), query));
    }

    @Route(trajectoryRoutes.canvasParticleFilterUniqueValues)
    canvasParticleFilterUniqueValues(
        @IdParam('trajectoryId') trajectoryId: string,
        @Query() query: ParticleFilterUniqueValuesQuery,
        @CurrentPrincipal() principal?: Principal
    ){
        return publicCanvasService.particleFilterUniqueValues({
            ...exposureScope(trajectoryId, viewerOf(principal), query),
            property: query.property,
            maxValues: query.maxValues
        });
    }

    @Route(trajectoryRoutes.canvasParticleFilterPreview)
    canvasParticleFilterPreview(
        @IdParam('trajectoryId') trajectoryId: string,
        @Query() query: ParticleFilterQuery,
        @CurrentPrincipal() principal?: Principal
    ){
        return publicCanvasService.particleFilterPreview(particleFilterInput(trajectoryId, viewerOf(principal), query));
    }

    @Route(trajectoryRoutes.canvasParticleFilterModel)
    canvasParticleFilterModel(
        @IdParam('trajectoryId') trajectoryId: string,
        @Query() query: ParticleFilterQuery,
        @CurrentPrincipal() principal?: Principal
    ){
        return publicCanvasService.filteredModelStream(particleFilterInput(trajectoryId, viewerOf(principal), query));
    }

    @Route(trajectoryRoutes.canvasPlugin)
    canvasPlugin(
        @IdParam('trajectoryId') trajectoryId: string,
        @IdParam('pluginId') pluginId: string,
        @CurrentPrincipal() principal?: Principal
    ){
        return publicCanvasService.plugin({
 trajectoryId, pluginId, userId: viewerOf(principal) 
});
    }

    @Route(trajectoryRoutes.canvasPluginListing)
    canvasPluginListing(
        @IdParam('trajectoryId') trajectoryId: string,
        @IdParam('pluginId') pluginId: string,
        @Pagination(LISTING_PAGE) page: Page,
        @Query() query: CanvasPluginListingQuery,
        @CurrentPrincipal() principal?: Principal
    ){
        return publicCanvasService.pluginListing({
            trajectoryId,
            pluginId,
            exposureName: query.exposureName,
            exposureId: query.exposureId,
            analysisId: query.analysisId,
            userId: viewerOf(principal)
        }, page);
    }

    @Route(trajectoryRoutes.canvasSubListing)
    canvasSubListing(
        @IdParam('trajectoryId') trajectoryId: string,
        @IdParam('analysisId') analysisId: string,
        @Param('exposureId') exposureId: string,
        @Param('timestep') timestep: string,
        @Param('subListingName') subListingName: string,
        @Pagination(LISTING_PAGE) page: Page,
        @CurrentPrincipal() principal?: Principal
    ){
        return publicCanvasService.subListing({
            trajectoryId,
            analysisId,
            exposureId,
            timestep: Number(timestep),
            subListingName,
            userId: viewerOf(principal)
        }, page);
    }

    @Route(trajectoryRoutes.canvasExposurePanels)
    canvasExposurePanels(
        @IdParam('trajectoryId') trajectoryId: string,
        @IdParam('analysisId') analysisId: string,
        @Param('timestep') timestep: string,
        @CurrentPrincipal() principal?: Principal
    ){
        return publicCanvasService.exposurePanels({
            trajectoryId,
            analysisId,
            timestep: Number(timestep),
            userId: viewerOf(principal)
        });
    }

    @Route(trajectoryRoutes.canvasExposureGlb)
    canvasExposureGlb(
        @IdParam('trajectoryId') trajectoryId: string,
        @IdParam('analysisId') analysisId: string,
        @Param('exposureId') exposureId: string,
        @Param('timestep') timestep: string,
        @CurrentPrincipal() principal?: Principal
    ){
        return publicCanvasService.pluginExposureGLB({
            trajectoryId,
            analysisId,
            exposureId,
            timestep,
            userId: viewerOf(principal)
        });
    }

    @Route(trajectoryRoutes.canvasFrameLog)
    canvasFrameLog(
        @IdParam('trajectoryId') trajectoryId: string,
        @IdParam('analysisId') analysisId: string,
        @Param('timestep') timestep: string,
        @Query('afterCursor') afterCursor?: string,
        @CurrentPrincipal() principal?: Principal
    ){
        return publicCanvasService.analysisFrameLog({
            trajectoryId,
            analysisId,
            timestep: Number(timestep),
            afterCursor,
            userId: viewerOf(principal)
        });
    }
}
