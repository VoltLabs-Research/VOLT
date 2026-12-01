import typia from 'typia';
import AIToolController from '@shared/ai/AIToolController';
import { AITool, AIToolAccess } from '@shared/ai/tool';
import type { AIToolScope } from '@shared/contracts/types/AiToolScope';
import type {
    CloneTrajectoryInput,
    DeleteTrajectoryFolderInput,
    DeleteTrajectoryInput,
    GetTrajectoryInput,
    GetTrajectoryTeamMetricsInput,
    ListPublicTrajectoriesInput,
    ListSampleSimulationsInput,
    ListTrajectoriesInput,
    MoveTrajectoryInput,
    UpdateTrajectoryInput
} from '@volt/contracts/modules/trajectory/ai-tools';
import { parsePagination } from '@pollium/readable/http/params';
import trajectoryCatalogService, { TRAJECTORY_PAGE } from '@modules/trajectory/services/trajectory/TrajectoryCatalogService';
import teamMetricsQueryService from '@modules/trajectory/services/trajectory/TeamMetricsQueryService';
import { cloneTrajectory } from '@modules/trajectory/services/trajectory/TrajectoryCloneService';
import trajectoryDownloadService from '@modules/trajectory/services/trajectory/TrajectoryDownloadService';
import { TeamArea } from '@volt/contracts/modules/team/access';

export default class TrajectoryAIToolController extends AIToolController {

    @AITool({
        name: 'list_trajectories',
        description: 'List trajectories in the team, optionally filtered by folder or search.',
        parameters: typia.llm.parameters<ListTrajectoriesInput>(),
        validate: typia.createValidate<ListTrajectoriesInput>(),
        access: AIToolAccess.Read,
        area: TeamArea.Trajectory
    })
    async listTrajectories(input: ListTrajectoriesInput & AIToolScope) {
        const { total, items: data } = await trajectoryCatalogService.getByTeamId(input, parsePagination(input, TRAJECTORY_PAGE));
        return {
            summary: `Found ${total} trajectories.`,
            data
        };
    }

    @AITool({
        name: 'list_public_trajectories',
        description: 'List the publicly shared trajectories for the team.',
        parameters: typia.llm.parameters<ListPublicTrajectoriesInput>(),
        validate: typia.createValidate<ListPublicTrajectoriesInput>(),
        access: AIToolAccess.Read,
        area: TeamArea.Trajectory
    })
    async listPublicTrajectories(input: ListPublicTrajectoriesInput & AIToolScope) {
        const { total, items: data } = await trajectoryCatalogService.listPublicByTeamId(input, parsePagination(input, TRAJECTORY_PAGE));
        return {
            summary: `Found ${total} public trajectories.`,
            data
        };
    }

    @AITool({
        name: 'list_sample_simulations',
        description: 'List the bundled sample simulations available to import.',
        parameters: typia.llm.parameters<ListSampleSimulationsInput>(),
        validate: typia.createValidate<ListSampleSimulationsInput>(),
        access: AIToolAccess.Read,
        area: TeamArea.Trajectory
    })
    async listSampleSimulations() {
        const samples = await trajectoryDownloadService.listSamples();
        return {
            summary: `Found ${samples.length} sample simulations.`,
            data: samples
        };
    }

    @AITool({
        name: 'get_trajectory',
        description: 'Get detailed information about a specific trajectory.',
        parameters: typia.llm.parameters<GetTrajectoryInput>(),
        validate: typia.createValidate<GetTrajectoryInput>(),
        access: AIToolAccess.Read,
        area: TeamArea.Trajectory
    })
    async getTrajectory(input: GetTrajectoryInput & AIToolScope) {
        const trajectory = await trajectoryCatalogService.getById(input.trajectoryId, input.teamId);
        return {
            summary: `Trajectory "${trajectory.name}" (${trajectory.status}).`,
            data: trajectory
        };
    }

    @AITool({
        name: 'get_trajectory_team_metrics',
        description: 'Get aggregate trajectory and storage metrics for the team.',
        parameters: typia.llm.parameters<GetTrajectoryTeamMetricsInput>(),
        validate: typia.createValidate<GetTrajectoryTeamMetricsInput>(),
        access: AIToolAccess.Read,
        area: TeamArea.Trajectory
    })
    async getTeamMetrics(input: GetTrajectoryTeamMetricsInput & AIToolScope) {
        const metrics = await teamMetricsQueryService.getTeamMetrics(input);
        return {
            summary: 'Retrieved team trajectory metrics.',
            data: metrics
        };
    }

    @AITool({
        name: 'update_trajectory',
        description: 'Rename a trajectory or change its public visibility.',
        parameters: typia.llm.parameters<UpdateTrajectoryInput>(),
        validate: typia.createValidate<UpdateTrajectoryInput>(),
        access: AIToolAccess.Write,
        area: TeamArea.Trajectory
    })
    updateTrajectory(input: UpdateTrajectoryInput & AIToolScope) {
        return trajectoryCatalogService.updateById(input);
    }

    @AITool({
        name: 'clone_trajectory',
        description: 'Clone an existing trajectory, optionally onto a target cluster.',
        parameters: typia.llm.parameters<CloneTrajectoryInput>(),
        validate: typia.createValidate<CloneTrajectoryInput>(),
        access: AIToolAccess.Write,
        area: TeamArea.Trajectory
    })
    cloneTrajectory(input: CloneTrajectoryInput & AIToolScope) {
        return cloneTrajectory(input);
    }

    @AITool({
        name: 'move_trajectory',
        description: 'Move a trajectory into a folder, or to the root when folderId is null.',
        parameters: typia.llm.parameters<MoveTrajectoryInput>(),
        validate: typia.createValidate<MoveTrajectoryInput>(),
        access: AIToolAccess.Write,
        area: TeamArea.Trajectory
    })
    moveTrajectory(input: MoveTrajectoryInput & AIToolScope) {
        return trajectoryCatalogService.move(input);
    }

    @AITool({
        name: 'delete_trajectory',
        description: 'Delete a trajectory and its analyses.',
        parameters: typia.llm.parameters<DeleteTrajectoryInput>(),
        validate: typia.createValidate<DeleteTrajectoryInput>(),
        access: AIToolAccess.Write,
        area: TeamArea.Trajectory
    })
    deleteTrajectory(input: DeleteTrajectoryInput & AIToolScope) {
        return trajectoryCatalogService.deleteById(input);
    }

    @AITool({
        name: 'delete_trajectory_folder',
        description: 'Delete a trajectory folder and all trajectories within it.',
        parameters: typia.llm.parameters<DeleteTrajectoryFolderInput>(),
        validate: typia.createValidate<DeleteTrajectoryFolderInput>(),
        access: AIToolAccess.Write,
        area: TeamArea.Trajectory
    })
    deleteTrajectoryFolder(input: DeleteTrajectoryFolderInput & AIToolScope) {
        return trajectoryCatalogService.deleteFolder(input.teamId, input.folderId);
    }
}
