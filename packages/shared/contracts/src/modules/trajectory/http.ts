import type { tags } from 'typia';
import type { PageQuery } from '@pollium/readable-contracts/http';
import type { SceneArtifactSourceType, TeamMetricsBucket } from './domain';

export interface TrajectoryUploadFileInput{
    name: string;
    size: number;
    type?: string;
}

export interface CreateTrajectoryUploadSessionInput{
    name?: string;
    files: TrajectoryUploadFileInput[];
    teamClusterId?: string;
    folderId?: string | null;
}

export interface CloneTrajectoryInput{
    sourceTrajectoryId: string;
    targetClusterId?: string;
}

export interface UpdateTrajectoryInput{
    name?: string;
    isPublic?: boolean;
}

export interface MoveTrajectoryInput{
    folderId: string | null;
}

export interface CreateTrajectoryFolderInput{
    title: string;
    parentId?: string | null;
}

export interface UpdateTrajectoryFolderInput{
    title: string;
}

export interface CreateColoredModelInput{
    analysisId?: string;
    timestep: string;
    exposureId?: string;
    property: string;
    startValue: number;
    endValue: number;
    gradient: string;
}

export enum ParticleFilterCombinator{
    And = 'AND',
    Or = 'OR'
}

export interface ParticleFilterConditionInput{
    property: string;
    operator: string;
    value: number | string;
    exposureId?: string;
}

export interface ApplyParticleFilterActionInput{
    analysisId?: string;
    timestep: string;
    action: 'delete' | 'highlight';
    combinator: ParticleFilterCombinator;
    conditions: ParticleFilterConditionInput[] & tags.MinItems<1>;
}


export interface TrajectoryListQuery extends PageQuery{
    // A folder's id, or `root` for the trajectories in no folder.
    folderId?: string;
    search?: string;
}

export interface TrajectoryFolderListQuery extends PageQuery{
    parentId?: string;
}

export interface PublicTrajectoryListQuery extends PageQuery{
    search?: string;
}

export interface SceneArtifactListQuery extends PageQuery{
    sourceType?: SceneArtifactSourceType;
    analysisId?: string;
    // `renderable-exposures` answers a plugin exposure's artifacts as the exposures they render.
    projection?: 'raw' | 'renderable-exposures';
    timestep?: number;
}

export interface TrajectoryMetricsQuery{
    // How many days back the series reaches.
    days?: number;
    bucket?: TeamMetricsBucket;
}

export interface TrajectoryDownloadQuery{
    name?: string;
    // Every frame's dump in one zip; one frame's dump otherwise.
    archive?: boolean;
    // The frame whose dump is sent, the first when it is not given.
    timestep?: number;
}

export interface TrajectoryAnalysesDownloadQuery{
    name?: string;
}

// The atoms of a frame, a page of them at a time.
export interface AtomsQuery{
    // Only `bin`, VOLT's columnar format, is answered.
    fmt?: string;
    page?: number & tags.Type<'uint32'>;
    limit?: number & tags.Type<'uint32'>;
    analysisId?: string;
}

// The frame and the exposure a color coding or a particle filter reads.
export interface ExposureQuery{
    timestep: number;
    analysisId?: string;
    exposureId?: string;
}

export interface ColorCodingStatsQuery extends ExposureQuery{
    property: string;
    // A modifier's property, or one of the frame's own.
    type: 'modifier' | 'base';
}

export interface ColorCodingModelQuery extends ExposureQuery{
    property: string;
    startValue: number;
    endValue: number;
    gradient: string;
}

export interface ParticleFilterUniqueValuesQuery extends ExposureQuery{
    property: string;
    maxValues?: number & tags.Type<'uint32'>;
}

export interface ParticleFilterQuery extends ExposureQuery{
    combinator: ParticleFilterCombinator;
    // The conditions as JSON, as the viewer writes them into the model's url.
    conditions?: string;
    action?: string;
}
