import PipelineRunEntity from '@modules/plugin/models/PipelineRun';
import { paginate, type Page } from '@shared/persistence/paginate';
import type { Paginated } from '@pollium/readable/http/responses';
import type { PipelineRun } from '@volt/contracts/modules/plugin/pipeline-run';

export const PIPELINE_RUN_PAGE = {
    defaultLimit: 50,
    maxLimit: 500
};

export interface GetPipelineRunsByTrajectoryIdInput{
    teamId: string;
    trajectoryId: string;
}

export const toWireRun = (run: PipelineRunEntity): PipelineRun => run.toJSON() as unknown as PipelineRun;

export const getPipelineRunsByTrajectoryId = async (
    input: GetPipelineRunsByTrajectoryIdInput,
    page: Page
): Promise<Paginated<PipelineRun>> => {
    const [runs, total] = await PipelineRunEntity.findAndCount({
        where: {
            team: input.teamId,
            trajectory: input.trajectoryId
        },
        order: { createdAt: 'DESC' },
        skip: page.offset,
        take: page.limit
    });

    return paginate([runs.map(toWireRun), total], page);
};
