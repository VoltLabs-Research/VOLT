import { In } from 'typeorm';
import type { FindOptionsOrder, FindOptionsRelations, FindOptionsSelect, FindOptionsWhere } from 'typeorm';
import AnalysisEntity from '@modules/analysis/models/Analysis';
import BaseModel from '@shared/persistence/BaseModel';
import { isEntityId } from '@shared/persistence/entity-id';
import { paginate, type Page } from '@shared/persistence/paginate';
import { AnalysisRelation } from '@modules/analysis/contracts/analysis';
import type { AnalysisRelationName } from '@modules/analysis/contracts/analysis';
import type { Analysis, AnalysisProps } from '@shared/contracts/types/AnalysisProps';
import type { Paginated } from '@pollium/readable/http/responses';
import { containsText } from '@shared/persistence/contains-text';

const NAME_SELECTION = {
    id: true,
    name: true
} as const;

const USER_SELECTION = {
    id: true,
    firstName: true,
    lastName: true,
    email: true,
    avatar: true
} as const;

interface AnalysisRelationBinding{
    relations: FindOptionsRelations<AnalysisEntity>;
    select?: FindOptionsSelect<AnalysisEntity>;
}

interface AnalysisRelationOptions{
    relations?: FindOptionsRelations<AnalysisEntity>;
    select?: FindOptionsSelect<AnalysisEntity>;
}

const RELATION_BINDINGS: Record<AnalysisRelationName, AnalysisRelationBinding> = {
    [AnalysisRelation.Plugin]: { relations: { pluginRef: true } },
    [AnalysisRelation.Trajectory]: {
        relations: { trajectoryRef: true },
        select: { trajectoryRef: NAME_SELECTION }
    },
    [AnalysisRelation.CreatedBy]: {
        relations: { createdByRef: true },
        select: { createdByRef: USER_SELECTION }
    },
    [AnalysisRelation.Team]: { relations: { teamRef: true } },
    [AnalysisRelation.ComputeCluster]: {
        relations: { computeClusterIdRef: true },
        select: { computeClusterIdRef: NAME_SELECTION }
    },
    [AnalysisRelation.StorageCluster]: {
        relations: { storageClusterIdRef: true },
        select: { storageClusterIdRef: NAME_SELECTION }
    }
};

const RELATION_WIRE_KEYS = [
    AnalysisRelation.Plugin,
    AnalysisRelation.Trajectory,
    AnalysisRelation.CreatedBy,
    AnalysisRelation.Team,
    AnalysisRelation.ComputeCluster,
    AnalysisRelation.StorageCluster
] as const;

export const buildAnalysisRelationOptions = (relations: readonly AnalysisRelationName[] = []): AnalysisRelationOptions => {
    if(relations.length === 0){
        return {};
    }

    const loadedRelations: FindOptionsRelations<AnalysisEntity> = {};
    const narrowedSelect: FindOptionsSelect<AnalysisEntity> = {};
    let hasSelect = false;

    for(const relation of relations){
        const binding = RELATION_BINDINGS[relation];
        Object.assign(loadedRelations, binding.relations);

        if(binding.select){
            Object.assign(narrowedSelect, binding.select);
            hasSelect = true;
        }
    }

    return {
        relations: loadedRelations,
        ...(hasSelect ? { select: narrowedSelect } : {})
    };
};

export const toAnalysisLike = (analysis: AnalysisEntity): Analysis => {
    const { _id, ...props } = analysis.toJSON();

    for(const key of RELATION_WIRE_KEYS){
        const value = props[key];
        if(value instanceof BaseModel){
            props[key] = value.toJSON();
        }
    }

    return {
        _id: String(_id),
        props: props as unknown as AnalysisProps
    };
};

interface FindAnalysesOptions{
    where: FindOptionsWhere<AnalysisEntity> | FindOptionsWhere<AnalysisEntity>[];
    relations?: readonly AnalysisRelationName[];
    order?: FindOptionsOrder<AnalysisEntity>;
    page: Page;
}

export const findAnalyses = async (options: FindAnalysesOptions): Promise<Paginated<AnalysisEntity>> => {
    const { where, relations, order, page } = options;

    const [analyses, total] = await AnalysisEntity.findAndCount({
        where,
        ...buildAnalysisRelationOptions(relations),
        ...(order === undefined ? {} : { order }),
        skip: page.offset,
        take: page.limit
    });

    return paginate([analyses, total], page);
};

export const toAnalysisLikePage = (analyses: Paginated<AnalysisEntity>, page: Page): Paginated<Analysis> => (
    paginate([analyses.items.map(toAnalysisLike), analyses.total], page)
);

interface AnalysisRuntimeTarget{
    analysisId: string;
    computeClusterId: string | undefined;
}

export const findRuntimeTargetsByTrajectoryId = async (trajectoryId: string): Promise<AnalysisRuntimeTarget[]> => {
    const analyses = await AnalysisEntity.find({
        where: { trajectory: trajectoryId },
        select: {
            id: true,
            computeClusterId: true
        }
    });

    return analyses.map((analysis) => ({
        analysisId: analysis.id,
        computeClusterId: analysis.computeClusterId || undefined
    }));
};

interface FindByTeamAndSearchOptions{
    teamId: string;
    search: string;
    trajectoryIds?: string[];
    relations?: readonly AnalysisRelationName[];
}

export const findByTeamAndSearch = async ({
    teamId,
    search,
    trajectoryIds = [],
    relations
}: FindByTeamAndSearchOptions, page: Page): Promise<Paginated<Analysis>> => {
    const normalizedSearch = search.trim();
    const where: FindOptionsWhere<AnalysisEntity>[] = [{
        team: teamId,
        pluginDisplayName: containsText(normalizedSearch)
    }];

    if(trajectoryIds.length > 0){
        where.push({
            team: teamId,
            trajectory: In(trajectoryIds)
        });
    }

    if(isEntityId(normalizedSearch)){
        where.push({
            team: teamId,
            id: normalizedSearch
        });
    }

    return toAnalysisLikePage(await findAnalyses({
        where,
        relations,
        order: { createdAt: 'DESC' },
        page
    }), page);
};
