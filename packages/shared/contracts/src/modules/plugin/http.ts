import type { tags } from 'typia';
import type { IWorkflow } from './workflow';
import type { PluginStatus } from './enums';

export interface ValidateWorkflowInput{
    workflow: IWorkflow;
    pluginId?: string;
}

export interface CreatePluginInput{
    workflow: IWorkflow;
}

export interface UpdatePluginInput{
    workflow?: IWorkflow;
    status?: PluginStatus;
}

export interface InstallRegistryPluginInput{
    name: string & tags.MinLength<1>;
    version?: string;
}

export interface UploadBinaryInput{
    fileName: string;
    size: number;
    type?: string;
    sha256?: string;
}

export interface CommitBinaryUploadInput{
    objectPath: string;
    fileName: string;
    size: number;
    sha256?: string;
}

export interface UpdatePipelineRunInput{
    name: string;
}

export type PipelineStageKind = 'plugin' | 'slice' | 'expression';

export interface ExecutePipelineStageInput{
    kind: PipelineStageKind;
    pluginId?: string;
    config: Record<string, unknown>;
}

export interface ExecutePipelineInput{
    // Extends this saved run instead of creating one: its stages stay, `stages` holds only the
    // new ones, and they run on the run's own timesteps so the saved stages are served from cache.
    pipelineRunId?: string;
    teamClusterId?: string;
    selectedTimesteps?: number[];
    timestep?: number;
    stages: ExecutePipelineStageInput[] & tags.MinItems<1>;
}
