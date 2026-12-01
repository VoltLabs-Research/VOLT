import type { BaseEntity, Ref } from '../../shared/base';
import type { User } from '../auth/domain';
import type { Team } from '../team/domain';
import type { TeamCluster } from '../cluster/domain';
import type { SimulationCell } from '../simulation-cell/domain';

export interface BoxBounds{
    xlo: number;
    xhi: number;
    ylo: number;
    yhi: number;
    zlo: number;
    zhi: number;
}

// A frame names its cell's trajectory by id; the simulation-cell endpoints send { _id, name }.
export interface TrajectoryFrameSimulationCell extends Omit<SimulationCell, 'trajectory'>{
    trajectory: string;
}

export interface TimestepInfo{
    timestep: number;
    natoms: number;
    simulationCell?: TrajectoryFrameSimulationCell;
}

export interface TrajectoryStats{
    totalFiles: number;
    totalSize: number;
}

export type TrajectoryStatus =
    | 'waiting-for-process'
    | 'queued'
    | 'processing'
    | 'completed'
    | 'failed';

// Only a single trajectory (get) sends frames; the listings send framesCount, atoms and
// firstTimestep instead.
export interface Trajectory extends BaseEntity{
    name: string;
    team: Ref<Team>;
    folder: string | null;
    status: TrajectoryStatus;
    isPublic: boolean;
    hasPreview: boolean;
    stats: TrajectoryStats;
    createdBy: Ref<User>;
    storageClusterId: Ref<TeamCluster>;
    frames?: TimestepInfo[];
    framesCount?: number;
    atoms?: number;
    firstTimestep?: number;
}

export interface TrajectoryWithFrames extends Trajectory{
    frames: TimestepInfo[];
}

// A row of the public team listing, which selects no folder, creator or storage cluster.
export type PublicTrajectory = Omit<Trajectory, 'folder' | 'createdBy' | 'storageClusterId'>;

export interface DiscoverTeam{
    _id: string;
    name: string;
}

export interface DiscoverTrajectoriesMeta{
    team: DiscoverTeam;
}

export interface TrajectoryFolder extends BaseEntity{
    title: string;
    parent: string | null;
    stats?: TrajectoryStats;
    // The folder subtree's most recently edited trajectories that have a preview, newest first.
    previewTrajectoryIds?: string[];
}

export const SCENE_ARTIFACT_SOURCE_TYPES = ['color-coding', 'particle-filter', 'plugin-exposure'] as const;
export type SceneArtifactSourceType = typeof SCENE_ARTIFACT_SOURCE_TYPES[number];

export const SCENE_ARTIFACT_STATUSES = ['ready', 'failed'] as const;
export type SceneArtifactStatus = typeof SCENE_ARTIFACT_STATUSES[number];

export interface SceneArtifactParticleFilterPropertyCondition{
    kind?: 'property';
    property: string;
    operator: string;
    value: number | string;
    exposureId?: string;
}

export interface SceneArtifactParams{
    property?: string;
    startValue?: number;
    endValue?: number;
    gradient?: string;
    operator?: string;
    value?: number | string;
    action?: 'delete' | 'highlight';
    exposureId?: string;
    // Position of the artifact when an exposure exports an array of entries.
    arrayIndex?: number;
    combinator?: 'AND' | 'OR';
    conditions?: SceneArtifactParticleFilterPropertyCondition[];
    style?: Record<string, unknown>;
}

export interface SceneArtifactTrajectory{
    _id: string;
    name: string;
    storageClusterId: Ref<TeamCluster>;
}

// The team listing joins the trajectory and the storage clusters; the trajectory listings send ids.
export interface SceneArtifact extends BaseEntity{
    trajectory: Ref<SceneArtifactTrajectory>;
    analysis: string | null;
    plugin: string | null;
    storageClusterId: Ref<TeamCluster>;
    sourceType: SceneArtifactSourceType;
    timestep: number;
    objectName: string;
    storageBucket: string;
    params: SceneArtifactParams;
    displayName: string;
    status: SceneArtifactStatus;
    metadata: Record<string, unknown>;
}

// A plugin-exposure artifact as the exposure it renders, sent for projection=renderable-exposures.
export interface RenderableSceneExposure{
    pluginId: string;
    analysisId?: string;
    exposureId: string;
    name: string;
    results: 'glb';
    canvas: true;
    raster: false;
    export: {
        exporter: string;
        type?: string;
        options: Record<string, unknown>;
    };
}

export type TeamMetricsBucket = 'day' | 'week';

export interface TeamMetricsChange{
    current: number;
    previous: number;
    changePercent: number;
}

export interface TeamMetricsRange{
    from: string;
    to: string;
    bucket: TeamMetricsBucket;
    days: number;
}

export interface TeamMetricsResponse{
    totals: {
        trajectories: number;
        analysis: number;
    };
    lastMonth: {
        trajectories: TeamMetricsChange;
        analysis: TeamMetricsChange;
    };
    series: {
        labels: string[];
        trajectories: number[];
        analysis: number[];
    };
    range: TeamMetricsRange;
}

export interface TrajectoryUploadPart{
    partNumber: number;
    offset: number;
    size: number;
    url: string;
    expiresAt: string;
}

export interface TrajectoryUploadSessionFile{
    index: number;
    originalName: string;
    size: number;
    contentType?: string;
    finalObjectKey: string;
    parts: TrajectoryUploadPart[];
}

export interface TrajectoryUploadSession{
    id: string;
    chunkSize: number;
    expiresAt: string;
    files: TrajectoryUploadSessionFile[];
}

export interface CreateTrajectoryUploadSessionResponse{
    trajectory: Trajectory;
    uploadSession: TrajectoryUploadSession;
}

export interface CommitTrajectoryUploadSessionResponse{
    trajectoryId: string;
}

export interface CloneTrajectoryResponse{
    trajectoryId: string;
    jobId: string;
    sourceTrajectoryId: string;
    destinationClusterId: string;
}

// A PNG data URL.
export type TrajectoryPreviewResponse = string;

export type AtomPropertyType = 'number' | 'string';

export interface ColorCodingPropertiesResponse{
    base: string[];
    modifiers: Record<string, string[]>;
    modifierTypes: Record<string, Record<string, AtomPropertyType>>;
}

export interface ColorCodingStatsResponse{
    min: number;
    max: number;
}

export interface ParticleFilterPropertiesResponse{
    dump: string[];
    perAtom: Record<string, string[]>;
    perAtomTypes: Record<string, Record<string, AtomPropertyType>>;
    exposureNames: Record<string, string>;
}

export interface ParticleFilterUniqueValuesResponse{
    values: Array<number | string>;
}

export interface ParticleFilterPreviewResponse{
    matchCount: number;
    totalAtoms: number;
}

export interface ApplyParticleFilterActionResponse{
    fileId: string;
    atomsResult: number;
    action: 'delete' | 'highlight';
}

export interface CanvasAccess{
    mode: 'read-only';
    isGuest: boolean;
    isPublic: boolean;
    hasTeamMembership: boolean;
}

export interface CanvasBootstrapFrame{
    timestep: number;
    natoms: number;
    // The frame's simulation cell id, or '' when it has none.
    simulationCell: string;
}

export interface CanvasBootstrapTrajectory{
    _id: string;
    name: string;
    status: TrajectoryStatus;
    isPublic: boolean;
    teamId: string;
    analysisIds: string[];
    frames: CanvasBootstrapFrame[];
}

export interface CanvasBootstrapResponse{
    access: CanvasAccess;
    trajectory: CanvasBootstrapTrajectory;
}
