import type { BaseEntity } from '../../shared/base';
import type { PipelineStageKind } from './http';

export interface PipelineRunStage{
    index: number;
    kind: PipelineStageKind;
    pluginId?: string;
    pluginDisplayName?: string;
    config: Record<string, unknown>;
    analysisId?: string;
    cachedFromAnalysisId?: string;
    cacheHit: boolean;
}

export interface PipelineRun extends BaseEntity{
    name: string | null;
    trajectory: string;
    team: string;
    createdBy: string | null;
    computeClusterId: string | null;
    storageClusterId: string | null;
    selectedTimesteps: number[];
    stages: PipelineRunStage[];
}
