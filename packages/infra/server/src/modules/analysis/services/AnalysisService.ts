import { eventBus } from '@pollium/readable/events/EventBus';
import type { Analysis, AnalysisProps } from '@shared/contracts/types/AnalysisProps';
import AnalysisEntity from '@modules/analysis/models/Analysis';
import {
    buildAnalysisRelationOptions,
    escapeLikePattern,
    findByTeamAndSearch,
    toAnalysisLike
} from '@modules/analysis/services/AnalysisQueries';
import { AnalysisRelation } from '@modules/analysis/contracts/analysis';
import type { AnalysisRelationName } from '@modules/analysis/contracts/analysis';
import analysisExecutionLogService from '@modules/analysis/services/AnalysisExecutionLogService';
import teamJobMaintenanceService from '@modules/jobs/services/TeamJobMaintenanceService';
import teamJobsService from '@modules/team/services/team-jobs/TeamJobsService';
import Trajectory from '@modules/trajectory/models/Trajectory';
import { ILike } from 'typeorm';
import type { FindOptionsOrder, FindOptionsWhere } from 'typeorm';
import { paginate, type Page } from '@shared/persistence/paginate';
import type { Paginated } from '@pollium/readable/http/responses';
import type { GetAnalysesByTeamIdItemView } from '@shared/contracts/operations/GetAnalysesByTeamId';
import type {
    GetAnalysisFrameLogInput,
    GetAnalysisFrameLogOutput
} from '@shared/contracts/operations/GetAnalysisFrameLog';
import { AnalysisErrors } from '@volt/contracts/modules/analysis/errors';
import { TeamErrors } from '@volt/contracts/modules/team/errors';
import { cascadeDeleteEach } from '@shared/events/cascadeDeleteEach';

export const ANALYSIS_PAGE = {
    defaultLimit: 100,
    maxLimit: 500
};

// A search answers its first matches, so its page is shorter than a listing's.
export const ANALYSIS_SEARCH_PAGE = {
    defaultLimit: 20,
    maxLimit: 500
};

const NEWEST_FIRST: FindOptionsOrder<AnalysisEntity> = { createdAt: 'DESC' };

const LIST_RELATIONS: readonly AnalysisRelationName[] = [
    AnalysisRelation.Trajectory,
    AnalysisRelation.Plugin,
    AnalysisRelation.ComputeCluster,
    AnalysisRelation.StorageCluster,
    AnalysisRelation.CreatedBy
];

const TRAJECTORY_LIST_RELATIONS: readonly AnalysisRelationName[] = [
    AnalysisRelation.Trajectory,
    AnalysisRelation.Plugin
];

interface GetAnalysesByTeamIdInput{
    teamId: string;
    search?: string;
}

interface GetAnalysesByTrajectoryIdInput{
    trajectoryId: string;
    teamId?: string;
}

interface RetryFailedFramesInput{
    analysisId: string;
    teamId: string;
    userId: string;
}

interface RetryFailedFramesResult{
    message: string;
    retriedFrames: number;
    totalFrames: number;
    failedTimesteps?: number[];
}

interface GetAnalysisByIdInput{
    teamId?: string;
    analysisId: string;
}

export type GetAnalysisByIdResult = AnalysisProps & { _id: string };

interface DeleteAnalysisByIdInput{
    teamId?: string;
    analysisId: string;
    userId?: string;
}

interface FindAllAnalysesOptions{
    where: FindOptionsWhere<AnalysisEntity>;
    relations?: readonly AnalysisRelationName[];
    order?: FindOptionsOrder<AnalysisEntity>;
}

class AnalysisService{
    async #searchTrajectoryIdsByTeamAndName(teamId: string, search: string): Promise<string[]>{
        const trajectories = await Trajectory.find({
            where: {
                team: teamId,
                name: ILike(`%${escapeLikePattern(search)}%`)
            },
            select: { id: true }
        });

        return trajectories.map((trajectory) => trajectory.id);
    }

    async #findAllAnalyses(options: FindAllAnalysesOptions, page: Page): Promise<Paginated<Analysis>>{
        const { where, relations, order } = options;

        const [analyses, total] = await AnalysisEntity.findAndCount({
            where,
            ...buildAnalysisRelationOptions(relations),
            ...(order === undefined ? {} : { order }),
            skip: page.offset,
            take: page.limit
        });

        return paginate([analyses.map((analysis) => toAnalysisLike(analysis)), total], page);
    }

    async getAnalysesByTeamId(input: GetAnalysesByTeamIdInput, page: Page): Promise<Paginated<GetAnalysesByTeamIdItemView>>{
        const { teamId } = input;
        const normalizedSearch = input.search?.trim();

        const results = normalizedSearch
            ? await findByTeamAndSearch({
                teamId,
                search: normalizedSearch,
                trajectoryIds: await this.#searchTrajectoryIdsByTeamAndName(teamId, normalizedSearch),
                relations: LIST_RELATIONS
            }, page)
            : await this.#findAllAnalyses({
                where: { team: teamId },
                relations: LIST_RELATIONS,
                order: NEWEST_FIRST
            }, page);

        const items = results.items.map((analysis: Analysis) => {
            const trajectory = analysis.props.trajectory as { name?: string } | string;

            return {
                ...analysis.props,
                _id: analysis._id,
                trajectoryName: typeof trajectory === 'string' ? undefined : trajectory?.name
            };
        });

        return paginate([items as unknown as GetAnalysesByTeamIdItemView[], results.total], page);
    }

    async getAnalysesByTrajectoryId(input: GetAnalysesByTrajectoryIdInput, page: Page): Promise<Paginated<GetAnalysisByIdResult>>{
        const where: FindOptionsWhere<AnalysisEntity> = { trajectory: input.trajectoryId };

        if(input.teamId){
            where.team = input.teamId;
        }

        const analyses = await this.#findAllAnalyses({
            where,
            relations: TRAJECTORY_LIST_RELATIONS,
            order: NEWEST_FIRST
        }, page);

        const items = analyses.items.map((analysis) => ({
            ...analysis.props,
            _id: analysis._id
        }));

        return paginate([items, analyses.total], page);
    }

    async getAnalysisFrameLog(input: GetAnalysisFrameLogInput): Promise<GetAnalysisFrameLogOutput>{
        const analysis = await AnalysisEntity.findOneBy({ id: input.analysisId });

        if(!analysis){
            throw AnalysisErrors.NotFound();
        }

        if(analysis.team !== input.teamId){
            throw TeamErrors.AccessDenied();
        }

        return analysisExecutionLogService.getFrameLog({
            analysisId: input.analysisId,
            teamId: input.teamId,
            trajectoryId: analysis.trajectory,
            timestep: input.timestep,
            afterCursor: input.afterCursor
        });
    }

    async retryFailedFrames(input: RetryFailedFramesInput): Promise<RetryFailedFramesResult>{
        const { analysisId, teamId } = input;

        const teamJobs = await teamJobsService.getFlatTeamJobs(teamId);
        const failedTimesteps: number[] = [];
        const failedJobIds: string[] = [];
        let totalFrames = 0;
        let failedFrames = 0;

        for(const job of teamJobs){
            if(job.analysisId !== analysisId){
                continue;
            }

            totalFrames += 1;
            if(job.status !== 'failed'){
                continue;
            }

            failedFrames += 1;
            failedJobIds.push(job.jobId);
            const timestep = job.timestep;
            if(timestep !== undefined){
                failedTimesteps.push(timestep);
            }
        }

        if(totalFrames === 0){
            const analysis = await AnalysisEntity.findOneBy({ id: analysisId });
            if(!analysis){
                throw AnalysisErrors.NotFound();
            }
            if(analysis.team !== teamId){
                throw TeamErrors.AccessDenied();
            }
        }

        if(failedFrames === 0){
            return {
                message: 'No failed frames found for this analysis',
                retriedFrames: 0,
                totalFrames,
                failedTimesteps: failedTimesteps.length > 0 ? failedTimesteps : undefined
            };
        }

        const retryResult = await teamJobMaintenanceService.retryJobs(teamId, failedJobIds);

        return {
            message: retryResult.retriedFrames > 0
                ? `Requested retry for ${retryResult.retriedFrames} failed frame(s)`
                : 'No retriable failed frames found for this analysis',
            retriedFrames: retryResult.retriedFrames,
            totalFrames,
            failedTimesteps: failedTimesteps.length > 0 ? failedTimesteps : undefined
        };
    }

    async #requireAnalysis(analysisId: string, teamId?: string): Promise<AnalysisEntity>{
        const analysis = await AnalysisEntity.findOneBy({ id: analysisId });

        if(!analysis){
            throw AnalysisErrors.NotFound();
        }

        if(teamId && analysis.team !== teamId){
            throw TeamErrors.AccessDenied();
        }

        return analysis;
    }

    async getAnalysisById(input: GetAnalysisByIdInput): Promise<GetAnalysisByIdResult>{
        const analysis = await this.#requireAnalysis(input.analysisId, input.teamId);
        const persisted = toAnalysisLike(analysis);

        return {
            ...persisted.props,
            _id: persisted._id
        };
    }

    async deleteAnalysisById(input: DeleteAnalysisByIdInput): Promise<{ success: boolean }>{
        const analysis = await this.#requireAnalysis(input.analysisId, input.teamId);

        const deleted = await AnalysisEntity.delete({ id: input.analysisId });

        if(deleted.affected === 0){
            throw AnalysisErrors.NotFound();
        }

        eventBus.emit('analysis.deleted', {
            analysisId: input.analysisId,
            trajectoryId: analysis.trajectory ?? '',
            pluginId: analysis.plugin ?? '',
            teamId: analysis.team ?? '',
            teamClusterId: analysis.storageClusterId ?? undefined,
            storageClusterId: analysis.storageClusterId ?? undefined,
            computeClusterId: analysis.computeClusterId ?? undefined,
            userId: input.userId ?? '',
            pluginDisplayName: analysis.pluginDisplayName
        });

        return { success: true };
    }

    // One by one, so each deletion announces itself and its own cleanup runs.
    async deleteAnalysesWhere(where: FindOptionsWhere<AnalysisEntity>, teamId: string, userId?: string): Promise<void>{
        const analyses = await AnalysisEntity.find({
            where,
            select: { id: true }
        });

        await cascadeDeleteEach({
            label: 'AnalysisService',
            ids: analyses.map((analysis) => analysis.id),
            deleteOne: async (analysisId) => {
                await this.deleteAnalysisById({
 analysisId, teamId, userId 
});
            }
        });
    }
}

export default new AnalysisService();
