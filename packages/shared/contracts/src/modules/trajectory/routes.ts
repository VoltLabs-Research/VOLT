import { get, post, patch, del } from '@pollium/readable-contracts/routing';
import type { PageOf } from '@pollium/readable-contracts/http';
import type { GetPluginExposurePanelsResponse } from '../plugin/panel';
import type { Plugin } from '../plugin/plugin';
import type {
    ListingRowData,
    PluginListingMeta,
    SubListingRowData,
    SubListingMeta
} from '../plugin/listing';
import type { Analysis, AnalysisFrameLogResponse } from '../analysis/domain';
import type { GetSimulationCellByTrajectoryResponse } from '../simulation-cell/domain';
import type {
    CreateTrajectoryUploadSessionInput,
    CloneTrajectoryInput,
    UpdateTrajectoryInput,
    MoveTrajectoryInput,
    CreateTrajectoryFolderInput,
    UpdateTrajectoryFolderInput,
    CreateColoredModelInput,
    ApplyParticleFilterActionInput,
    TrajectoryListQuery,
    TrajectoryFolderListQuery,
    PublicTrajectoryListQuery,
    SceneArtifactListQuery,
    TrajectoryDownloadQuery,
    TrajectoryMetricsQuery,
    TrajectoryAnalysesDownloadQuery,
    AtomsQuery,
    ExposureQuery,
    ColorCodingStatsQuery,
    ColorCodingModelQuery,
    ParticleFilterUniqueValuesQuery,
    ParticleFilterQuery
} from './http';
import type { CanvasPluginListingQuery } from '../plugin/http';
import type { SimulationCellFrameQuery } from '../simulation-cell/http';
import type {
    Trajectory,
    TrajectoryWithFrames,
    PublicTrajectory,
    DiscoverTrajectoriesMeta,
    TrajectoryFolder,
    SceneArtifact,
    RenderableSceneExposure,
    TeamMetricsResponse,
    CreateTrajectoryUploadSessionResponse,
    CommitTrajectoryUploadSessionResponse,
    CloneTrajectoryResponse,
    TrajectoryPreviewResponse,
    ColorCodingPropertiesResponse,
    ColorCodingStatsResponse,
    ParticleFilterPropertiesResponse,
    ParticleFilterUniqueValuesResponse,
    ParticleFilterPreviewResponse,
    ApplyParticleFilterActionResponse,
    CanvasBootstrapResponse
} from './domain';

export const trajectoryRoutes = {
    listSamples: get<string[]>('/api/teams/:teamId/sample-simulations'),
    downloadSamples: get<void>('/api/teams/:teamId/sample-simulations/:filename'),
    listTeamSceneArtifacts: get<PageOf<SceneArtifact>, SceneArtifactListQuery>('/api/teams/:teamId/scene-artifacts'),
    createUploadSession: post<CreateTrajectoryUploadSessionInput, CreateTrajectoryUploadSessionResponse>('/api/teams/:teamId/trajectories/upload-sessions'),
    commitUploadSession: post<void, CommitTrajectoryUploadSessionResponse>('/api/teams/:teamId/trajectories/upload-sessions/:uploadSessionId/commits'),
    cancelUploadSession: del('/api/teams/:teamId/trajectories/upload-sessions/:uploadSessionId'),
    list: get<PageOf<Trajectory>, TrajectoryListQuery>('/api/teams/:teamId/trajectories'),
    clone: post<CloneTrajectoryInput, CloneTrajectoryResponse>('/api/teams/:teamId/trajectories/clones'),

    listFolders: get<PageOf<TrajectoryFolder>, TrajectoryFolderListQuery>('/api/teams/:teamId/trajectory-folders'),
    getFolder: get<TrajectoryFolder>('/api/teams/:teamId/trajectory-folders/:folderId'),
    createFolder: post<CreateTrajectoryFolderInput, TrajectoryFolder>('/api/teams/:teamId/trajectory-folders'),
    updateFolder: patch<UpdateTrajectoryFolderInput, TrajectoryFolder>('/api/teams/:teamId/trajectory-folders/:folderId'),
    removeFolder: del('/api/teams/:teamId/trajectory-folders/:folderId'),

    getMetrics: get<TeamMetricsResponse, TrajectoryMetricsQuery>('/api/teams/:teamId/trajectory-metrics'),
    getPreview: get<TrajectoryPreviewResponse>('/api/teams/:teamId/trajectories/:trajectoryId/preview'),
    downloadAnalyses: get<void, TrajectoryAnalysesDownloadQuery>('/api/teams/:teamId/trajectories/:trajectoryId/analyses/download'),
    download: get<void, TrajectoryDownloadQuery>('/api/teams/:teamId/trajectories/:trajectoryId/download'),
    // A binary column buffer, with its paging in X-Atom-* headers; canvasAtoms too.
    getAtoms: get<void, AtomsQuery>('/api/teams/:teamId/trajectories/:trajectoryId/frames/:timestep/atoms'),
    getSceneArtifacts: get<PageOf<SceneArtifact | RenderableSceneExposure>, SceneArtifactListQuery>('/api/teams/:teamId/trajectories/:trajectoryId/scene-artifacts'),
    move: patch<MoveTrajectoryInput, void>('/api/teams/:teamId/trajectories/:trajectoryId/folder'),
    get: get<TrajectoryWithFrames>('/api/teams/:teamId/trajectories/:trajectoryId'),
    update: patch<UpdateTrajectoryInput, Trajectory>('/api/teams/:teamId/trajectories/:trajectoryId'),
    remove: del('/api/teams/:teamId/trajectories/:trajectoryId'),

    colorCodingProperties: get<ColorCodingPropertiesResponse, ExposureQuery>('/api/teams/:teamId/trajectories/:trajectoryId/color-codings/properties'),
    colorCodingStats: get<ColorCodingStatsResponse, ColorCodingStatsQuery>('/api/teams/:teamId/trajectories/:trajectoryId/color-codings/stats'),
    colorCodingModel: get<void, ColorCodingModelQuery>('/api/teams/:teamId/trajectories/:trajectoryId/color-codings/model'),
    colorCodingCreate: post<CreateColoredModelInput, void>('/api/teams/:teamId/trajectories/:trajectoryId/color-codings'),

    particleFilterProperties: get<ParticleFilterPropertiesResponse, ExposureQuery>('/api/teams/:teamId/trajectories/:trajectoryId/particle-filters/properties'),
    particleFilterPreview: get<ParticleFilterPreviewResponse, ParticleFilterQuery>('/api/teams/:teamId/trajectories/:trajectoryId/particle-filters/previews'),
    particleFilterUniqueValues: get<ParticleFilterUniqueValuesResponse, ParticleFilterUniqueValuesQuery>('/api/teams/:teamId/trajectories/:trajectoryId/particle-filters/unique-values'),
    particleFilterModel: get<void, ParticleFilterQuery>('/api/teams/:teamId/trajectories/:trajectoryId/particle-filters/model'),
    particleFilterApply: post<ApplyParticleFilterActionInput, ApplyParticleFilterActionResponse>('/api/teams/:teamId/trajectories/:trajectoryId/particle-filters'),

    lodOctreeMetadata: get<void>('/api/teams/:teamId/trajectories/:trajectoryId/analyses/:analysisId/exposures/:exposureId/octree-metadata'),

    discoverListPublicTrajectories: get<PageOf<PublicTrajectory, DiscoverTrajectoriesMeta>, PublicTrajectoryListQuery>('/api/public/teams/:teamId/trajectories'),

    canvasBootstrap: get<CanvasBootstrapResponse>('/api/public/trajectories/:trajectoryId/bootstrap'),
    canvasTrajectory: get<TrajectoryWithFrames>('/api/public/trajectories/:trajectoryId'),
    canvasPreview: get<TrajectoryPreviewResponse>('/api/public/trajectories/:trajectoryId/preview'),
    canvasAnalyses: get<PageOf<Analysis>>('/api/public/trajectories/:trajectoryId/analyses'),
    canvasDump: get<void>('/api/public/trajectories/:trajectoryId/dumps/:timestep'),
    canvasGlb: get<void>('/api/public/trajectories/:trajectoryId/frames/:timestep/glb'),
    canvasAtoms: get<void, AtomsQuery>('/api/public/trajectories/:trajectoryId/frames/:timestep/atoms'),
    canvasSimulationCell: get<GetSimulationCellByTrajectoryResponse, SimulationCellFrameQuery>('/api/public/trajectories/:trajectoryId/simulation-cell'),
    canvasSceneArtifacts: get<PageOf<SceneArtifact | RenderableSceneExposure>, SceneArtifactListQuery>('/api/public/trajectories/:trajectoryId/scene-artifacts'),

    canvasColorCodingProperties: get<ColorCodingPropertiesResponse, ExposureQuery>('/api/public/trajectories/:trajectoryId/color-codings/properties'),
    canvasColorCodingStats: get<ColorCodingStatsResponse, ColorCodingStatsQuery>('/api/public/trajectories/:trajectoryId/color-codings/stats'),
    canvasColorCodingModel: get<void, ColorCodingModelQuery>('/api/public/trajectories/:trajectoryId/color-codings/model'),

    canvasParticleFilterProperties: get<ParticleFilterPropertiesResponse, ExposureQuery>('/api/public/trajectories/:trajectoryId/particle-filters/properties'),
    canvasParticleFilterUniqueValues: get<ParticleFilterUniqueValuesResponse, ParticleFilterUniqueValuesQuery>('/api/public/trajectories/:trajectoryId/particle-filters/unique-values'),
    canvasParticleFilterPreview: get<ParticleFilterPreviewResponse, ParticleFilterQuery>('/api/public/trajectories/:trajectoryId/particle-filters/preview'),
    canvasParticleFilterModel: get<void, ParticleFilterQuery>('/api/public/trajectories/:trajectoryId/particle-filters/model'),

    canvasPlugin: get<Plugin>('/api/public/trajectories/:trajectoryId/plugins/:pluginId'),
    canvasPluginListing: get<PageOf<ListingRowData, PluginListingMeta>, CanvasPluginListingQuery>('/api/public/trajectories/:trajectoryId/plugins/:pluginId/listings'),
    canvasSubListing: get<PageOf<SubListingRowData, SubListingMeta>>('/api/public/trajectories/:trajectoryId/analyses/:analysisId/sub-listings/:exposureId/:timestep/:subListingName'),
    canvasExposureGlb: get<void>('/api/public/trajectories/:trajectoryId/exposures/:analysisId/:exposureId/:timestep/glb'),
    canvasFrameLog: get<AnalysisFrameLogResponse>('/api/public/trajectories/:trajectoryId/analyses/:analysisId/logs/:timestep'),
    canvasExposurePanels: get<GetPluginExposurePanelsResponse>('/api/public/trajectories/:trajectoryId/analyses/:analysisId/panels/:timestep')
} as const;
