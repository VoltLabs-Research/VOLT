import { ErrorCodes } from '@core/constants/error-codes';
import AnalysisEntity from '@modules/analysis/models/Analysis';
import { AnalysisArtifactStatus, AnalysisStatus } from '@modules/analysis/contracts/analysis';
import { toAnalysisLike } from '@modules/analysis/services/AnalysisQueries';
import { requirePlugin } from '@modules/plugin/services/plugin/PluginQueries';
import type { PipelineStageExecutionInput } from '@modules/plugin/services/plugin/PluginExecutionRouter';
import { resolveExpectedArtifacts } from '@modules/plugin/services/plugin/expected-analysis-artifacts';
import {
    cannotExecute,
    resolveExecutionClosure
} from '@modules/plugin/services/plugin/plugin-execution-closure';
import {
    resolvePluginDisplayName,
    computePipelineStageHash
} from '@modules/plugin/services/plugin/WorkflowProjection';
import workflowValidatorService, { WorkflowValidationMode } from '@modules/plugin/services/plugin/WorkflowValidatorService';
import storagePlacementService from '@modules/cluster/services/storage/StoragePlacementService';
import ApplicationError from '@shared/errors/ApplicationError';
import type { Analysis } from '@shared/contracts/types/AnalysisProps';
import { PluginStatus } from '@volt/contracts/modules/plugin/enums';
import type { ExecutePipelineStageInput } from '@volt/contracts/modules/plugin/http';
import { sanitizeVisibleArgumentConfig } from '@volt/contracts/modules/plugin/arguments';
import type { TrajectoryFrame } from '@volt/contracts/modules/analysis/daemon';
import type { RoutePluginExecutionInput } from '@modules/plugin/services/plugin/plugin-dispatch-payload';

export interface PlannedStage {
    stageHash: string;
    execution: PipelineStageExecutionInput;
    createdAnalysis?: Analysis;
    pluginDisplayName: string;
    analysisId: string;
    cacheHit: boolean;
    config: Record<string, unknown>;
}

export interface PlanPluginStageParams {
    stage: ExecutePipelineStageInput;
    userId: string;
    teamId: string;
    trajectoryId: string;
    trajectoryName: string;
    trajectoryFrames: TrajectoryFrame[];
    storageClusterId?: string;
    computeClusterId: string;
    upstreamStageHashes: string[];
    selectedTimesteps: number[];
    timestep?: number;
    pipelineRunId: string;
    stageIndex: number;
}

const ANALYSIS_EXECUTION_METADATA_KEY = '__voltExecution';

class PluginStagePlanner {
    async planPluginStage({
        stage,
        userId,
        teamId,
        trajectoryId,
        trajectoryName,
        trajectoryFrames,
        storageClusterId,
        computeClusterId,
        upstreamStageHashes,
        selectedTimesteps,
        timestep,
        pipelineRunId,
        stageIndex
    }: PlanPluginStageParams): Promise<PlannedStage> {
        if (!stage.pluginId) {
            throw ApplicationError.badRequest(ErrorCodes.PLUGIN_NOT_FOUND, 'Pipeline plugin stage is missing a pluginId');
        }

        const plugin = await requirePlugin(stage.pluginId, teamId);
        if (plugin.props.status !== PluginStatus.PUBLISHED) {
            throw ApplicationError.badRequest(ErrorCodes.PLUGIN_NOT_FOUND, `Plugin ${stage.pluginId} is not published`);
        }

        const { isValid, errors } = await workflowValidatorService.validate(
            plugin.props.workflow.props,
            plugin.id,
            WorkflowValidationMode.Strict
        );
        if (!isValid) {
            const detail = errors?.length ? `: ${errors.join('; ')}` : '';
            throw cannotExecute(`Plugin workflow is invalid${detail}`);
        }

        const pluginDisplayName = resolvePluginDisplayName(plugin.props.workflow);
        if (!pluginDisplayName) {
            throw cannotExecute('Modifier node must define a non-empty name');
        }

        const config = sanitizeVisibleArgumentConfig(plugin.props.arguments ?? [], stage.config);
        const sharedExposureIds = (plugin.props.exposures ?? [])
            .map((exposure) => exposure.id)
            .filter((exposureId): exposureId is string => Boolean(exposureId));
        const stageHash = computePipelineStageHash({
            trajectoryId,
            selectedTimesteps,
            upstreamStageHashes,
            pluginId: plugin._id,
            pluginBinaryHash: plugin.props.workflow.entrypoint?.binaryHash,
            config
        });

        const cached = await AnalysisEntity.findOneBy({
            pipelineStageHash: stageHash,
            status: AnalysisStatus.Completed,
            trajectory: trajectoryId
        });
        if (cached) {
            return {
                stageHash,
                pluginDisplayName,
                analysisId: cached.id,
                cacheHit: true,
                config,
                execution: {
                    kind: 'plugin',
                    cacheHit: true,
                    cacheSourceAnalysisId: cached.id,
                    sharedExposureIds
                }
            };
        }

        const closure = await resolveExecutionClosure(plugin, config);

        if (plugin.props.workflow.entrypoint?.binaryObjectPath) {
            await storagePlacementService.ensurePlacement('plugin-binary', plugin.id);
        }

        const analysisEntity = await AnalysisEntity.create({
            plugin: plugin._id,
            pluginDisplayName,
            computeClusterId,
            storageClusterId,
            config: {
                ...config,
                [ANALYSIS_EXECUTION_METADATA_KEY]: { selectedTimesteps }
            },
            pipelineStageHash: stageHash,
            pipelineRunId,
            pipelineStageIndex: stageIndex,
            team: teamId,
            trajectory: trajectoryId,
            createdBy: userId,
            startedAt: new Date(),
            artifactStatus: AnalysisArtifactStatus.Pending,
            expectedArtifacts: resolveExpectedArtifacts(plugin, config),
            stages: [],
            childAnalyses: []
        }).save();
        await storagePlacementService.ensurePlacement('analysis', analysisEntity.id);
        const analysis = toAnalysisLike(analysisEntity);

        const execution: RoutePluginExecutionInput = {
            teamClusterId: computeClusterId,
            analysis,
            analysisId: analysis._id,
            pluginDisplayName,
            trajectoryId,
            trajectoryName,
            trajectoryFrames,
            teamId,
            plugin,
            pluginDependencies: closure.plugins,
            pluginReferenceExecutions: closure.executions,
            config,
            selectedTimesteps,
            timestep
        };

        return {
            stageHash,
            pluginDisplayName,
            analysisId: analysis._id,
            cacheHit: false,
            config,
            execution: {
                kind: 'plugin',
                execution,
                sharedExposureIds
            },
            createdAnalysis: analysis
        };
    }
}

export default new PluginStagePlanner();
