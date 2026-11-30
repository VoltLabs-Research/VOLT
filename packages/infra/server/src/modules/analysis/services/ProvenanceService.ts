import { ErrorCodes } from '@core/constants/error-codes';
import logger from '@shared/logger';
import ApplicationError from '@shared/errors/ApplicationError';
import AnalysisProvenanceEntity from '@modules/analysis/models/AnalysisProvenance';
import { tableRef } from '@pollium/readable/database/queries';
import { And, Between, Equal, LessThanOrEqual, MoreThanOrEqual, Raw } from 'typeorm';
import type { FindOperator, FindOptionsWhere } from 'typeorm';

const QUERY_DEFAULT_LIMIT = 50;

interface RecordProvenanceInput{
    pluginName: string;
    pluginVersion: string;
    parameters: Record<string, unknown>;
    inputFrameContentHash: string;
    atomCount: number;
    frameIndex: number;
    trajectoryId: string;
    coreToolkitVersion: string;
    rngSeed?: number;
    executedAt: Date;
    executedBy: string;
    executionTimeMs: number;
    outputArtifactIds: string[];
}

interface ProvenanceReproduction{
    command: string;
    provenanceId: string;
}

interface QueryProvenanceFilters{
    teamId: string;
    pluginName?: string;
    pluginVersion?: string;
    trajectoryId?: string;
    executedBy?: string;
    fromDate?: Date;
    toDate?: Date;
    limit?: number;
    skip?: number;
}

// A record belongs to the team of the trajectory it was computed on; a team reaches no other team's
// records, whatever ids it names.
const ofTeamTrajectories = (teamId: string): FindOperator<string> => {
    const trajectories = tableRef(AnalysisProvenanceEntity.getRepository().manager, 'Trajectory');

    return Raw(
        (alias) => `${alias} IN (SELECT "${trajectories.primaryKey}" FROM ${trajectories.table} WHERE "${trajectories.column('team')}" = :teamId)`,
        { teamId }
    );
};

export class ProvenanceService{

    async recordAnalysisExecution(input: RecordProvenanceInput): Promise<AnalysisProvenanceEntity>{
        const reproductionCommand = `voltcli analyze --plugin ${input.pluginName}@${input.pluginVersion} --provenance-replay`;

        const provenance = await AnalysisProvenanceEntity.create({
            pluginName: input.pluginName,
            pluginVersion: input.pluginVersion,
            parameters: input.parameters,
            inputFrameContentHash: input.inputFrameContentHash,
            inputFrameMetadata: {
                atomCount: input.atomCount,
                frameIndex: input.frameIndex,
                trajectoryId: input.trajectoryId
            },
            trajectoryId: input.trajectoryId,
            coreToolkitVersion: input.coreToolkitVersion,
            rngSeed: input.rngSeed ?? null,
            executedAt: input.executedAt,
            executedBy: input.executedBy,
            executionTimeMs: input.executionTimeMs,
            outputArtifactIds: input.outputArtifactIds,
            reproductionCommand
        }).save();

        logger.info(
            {
                provenanceId: provenance.id,
                plugin: input.pluginName,
                version: input.pluginVersion
            },
            'Analysis provenance recorded'
        );

        return provenance;
    }

    async getRequired(teamId: string, id: string): Promise<AnalysisProvenanceEntity>{
        const record = await AnalysisProvenanceEntity.findOneBy({
            id,
            trajectoryId: ofTeamTrajectories(teamId)
        });
        if(!record){
            throw ApplicationError.notFound(ErrorCodes.ANALYSIS_PROVENANCE_NOT_FOUND, 'Provenance record not found');
        }
        return record;
    }

    async getReproduction(teamId: string, id: string): Promise<ProvenanceReproduction>{
        const record = await this.getRequired(teamId, id);
        return {
            command: record.reproductionCommand,
            provenanceId: id
        };
    }

    async queryProvenance(filters: QueryProvenanceFilters): Promise<AnalysisProvenanceEntity[]>{
        const where: FindOptionsWhere<AnalysisProvenanceEntity> = {
            trajectoryId: filters.trajectoryId
                ? And(Equal(filters.trajectoryId), ofTeamTrajectories(filters.teamId))
                : ofTeamTrajectories(filters.teamId)
        };
        if(filters.pluginName) where.pluginName = filters.pluginName;
        if(filters.pluginVersion) where.pluginVersion = filters.pluginVersion;
        if(filters.executedBy) where.executedBy = filters.executedBy;
        if(filters.fromDate && filters.toDate){
            where.executedAt = Between(filters.fromDate, filters.toDate);
        }else if(filters.fromDate){
            where.executedAt = MoreThanOrEqual(filters.fromDate);
        }else if(filters.toDate){
            where.executedAt = LessThanOrEqual(filters.toDate);
        }

        return AnalysisProvenanceEntity.find({
            where,
            order: { executedAt: 'DESC' },
            skip: filters.skip ?? 0,
            take: filters.limit ?? QUERY_DEFAULT_LIMIT
        });
    }
}
