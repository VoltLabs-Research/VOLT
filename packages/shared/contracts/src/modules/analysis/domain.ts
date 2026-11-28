import type { BaseEntity, Ref } from '../../shared/base';
import type { ExecutionLogSegment } from '../cluster/daemon-events';
import type { Plugin } from '../plugin/plugin';

export interface AnalysisTrajectory{
    _id: string;
    name: string;
}

export interface AnalysisTeamCluster{
    _id: string;
    name: string;
}

export interface AnalysisCreator{
    _id: string;
    email: string;
    firstName: string;
    lastName: string;
    avatar: string | null;
}

export type AnalysisArtifactStatus = 'pending' | 'generating' | 'uploading' | 'ready' | 'failed';

export type AnalysisStageStatus = 'pending' | 'running' | 'completed' | 'failed' | 'cached';

export type AnalysisStageKind = 'system' | 'plugin-ref' | 'entrypoint' | 'exposure' | 'artifact-upload';

export interface AnalysisExpectedArtifact{
    exposureId: string;
    name: string;
    pluginId?: string;
    exporter?: string;
    exportType?: string;
    status: AnalysisArtifactStatus;
    isPrimary?: boolean;
    objectName?: string;
    readyAt?: string;
    produced?: boolean;
}

export interface AnalysisStage{
    stageKey: string;
    label: string;
    type: AnalysisStageKind;
    status: AnalysisStageStatus;
    timestep?: number;
    pluginId?: string;
    pluginDisplayName?: string;
    nodeId?: string;
    exposureId?: string;
    configHash?: string;
    cacheHit?: boolean;
    detail?: string;
    startedAt?: string;
    finishedAt?: string;
    durationMs?: number;
}

export interface AnalysisChildAnalysis{
    id: string;
    pluginId: string;
    pluginDisplayName?: string;
    configHash?: string;
    timestep?: number;
    status: AnalysisStageStatus;
    cacheHit?: boolean;
    startedAt?: string;
    finishedAt?: string;
    durationMs?: number;
}

// A single analysis (getById) sends its relations as ids.
export interface AnalysisRecord extends BaseEntity{
    plugin: string;
    pluginDisplayName: string;
    config: Record<string, unknown>;
    trajectory: string;
    team: string;
    createdBy: string;
    computeClusterId: string | null;
    storageClusterId: string | null;
    pipelineStageHash: string | null;
    pipelineRunId: string | null;
    pipelineStageIndex: number | null;
    totalFrames: number;
    startedAt: string | null;
    finishedAt: string | null;
    status: string;
    artifactStatus: AnalysisArtifactStatus;
    expectedArtifacts: AnalysisExpectedArtifact[];
    stages: AnalysisStage[];
    childAnalyses: AnalysisChildAnalysis[];
}

// A list row. Every list loads the trajectory; the team and trajectory lists load the plugin (global
// search leaves it an id), and only the team list loads the creator and the clusters and adds
// `trajectoryName`.
export interface Analysis extends Omit<AnalysisRecord, 'plugin' | 'trajectory' | 'createdBy' | 'computeClusterId' | 'storageClusterId'>{
    plugin: Ref<Plugin>;
    trajectory: AnalysisTrajectory;
    createdBy: Ref<AnalysisCreator>;
    computeClusterId: Ref<AnalysisTeamCluster> | null;
    storageClusterId: Ref<AnalysisTeamCluster> | null;
    trajectoryName?: string;
}

export interface RetryFailedFramesResponse{
    retriedFrames: number;
    totalFrames: number;
    failedTimesteps?: number[];
}

export type AnalysisFrameLogStatus = 'pending' | 'running' | 'completed' | 'failed';

export interface AnalysisFrameLogResponse{
    analysisId: string;
    teamId: string;
    trajectoryId: string;
    timestep: number;
    status: AnalysisFrameLogStatus;
    sealed: boolean;
    truncated: boolean;
    nextCursor: string | null;
    segments: ExecutionLogSegment[];
}

export interface ProvenanceInputFrameMetadata{
    atomCount: number;
    frameIndex: number;
    trajectoryId: string;
}

export interface ProvenanceRecord extends BaseEntity{
    pluginName: string;
    pluginVersion: string;
    parameters: Record<string, unknown>;
    inputFrameContentHash: string;
    inputFrameMetadata: ProvenanceInputFrameMetadata;
    trajectoryId: string;
    coreToolkitVersion: string;
    rngSeed: number | null;
    executedAt: string;
    executedBy: string;
    executionTimeMs: number;
    outputArtifactIds: string[] | null;
    reproductionCommand: string;
}

export interface ProvenanceReproduceResponse{
    command: string;
    provenanceId: string;
}
