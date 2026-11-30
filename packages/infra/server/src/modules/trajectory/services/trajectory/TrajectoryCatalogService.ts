import { ErrorCodes } from '@core/constants/error-codes';

import Trajectory from '@modules/trajectory/models/Trajectory';
import CatalogFolder from '@shared/persistence/models/CatalogFolder';
import Team from '@modules/team/models/Team';
import { CatalogFolderKind } from '@shared/catalog/CatalogFolder';
import CatalogFolderService, { CATALOG_FOLDER_PAGE } from '@shared/catalog/CatalogFolderService';

import {
    escapeLikePattern,
    findRuntimeTargetsByTrajectoryId
} from '@modules/analysis/services/AnalysisQueries';
import { getTrajectoryFrames } from '@modules/trajectory/services/trajectory/TrajectoryReader';
import {
    LISTING_RELATIONS,
    PUBLIC_LISTING_SELECTION,
    toTrajectoryRecord,
    withFrameSummaries
} from '@modules/trajectory/services/trajectory/trajectory-record';

import ApplicationError from '@shared/errors/ApplicationError';
import eventBus from '@shared/events/PostgresEventBus';
import { paginate, type Page } from '@shared/persistence/paginate';

import { ILike, In, IsNull } from 'typeorm';
import type { FindOptionsWhere } from 'typeorm';
import type { Paginated } from '@pollium/readable/http/responses';
import type { TrajectoryStats } from '@volt/contracts/modules/trajectory/domain';
import type {
    GetTrajectoriesByTeamIdInput,
    ListPublicTeamTrajectoriesInput,
    MoveTrajectoryInput,
    PublicTeamDiscoveryView,
    PublicTeamTrajectoriesMeta,
    TrajectoryRecord,
    UpdateTrajectoryByIdInput
} from '@modules/trajectory/services/TrajectoryServiceTypes';

export type TrajectoryFolderView = Awaited<ReturnType<CatalogFolderService['get']>>;
export type TrajectoryFolderListingView = TrajectoryFolderView & { stats: TrajectoryStats; previewTrajectoryIds: string[] };

interface FolderSummary {
    stats: TrajectoryStats;
    previewTrajectoryIds: string[];
}
export type TrajectoryFolderQuery = Parameters<CatalogFolderService['list']>[1];

export { CATALOG_FOLDER_PAGE as TRAJECTORY_FOLDER_PAGE };

const EMPTY_TRAJECTORY_STATS: TrajectoryStats = {
    totalFiles: 0,
    totalSize: 0
};

const addTrajectoryStats = (target: TrajectoryStats, source: TrajectoryStats | null | undefined): TrajectoryStats => ({
    totalFiles: target.totalFiles + (Number(source?.totalFiles) || 0),
    totalSize: target.totalSize + (Number(source?.totalSize) || 0)
});

export const TRAJECTORY_PAGE = {
    defaultLimit: 20,
    maxLimit: 500
};

// How many trajectory previews a folder card stacks.
const FOLDER_PREVIEW_LIMIT = 3;

// A team route reaches only the team's own trajectories; the public canvas leaves the team out and
// checks access itself.
const requireTrajectoryWithTeam = async (trajectoryId: string, teamId?: string): Promise<Trajectory> => {
    const trajectory = await Trajectory.findOne({
        where: {
            id: trajectoryId,
            ...(teamId === undefined ? {} : { team: teamId })
        },
        relations: { teamRef: true }
    });
    if (!trajectory) {
        throw ApplicationError.notFound(ErrorCodes.TRAJECTORY_NOT_FOUND, 'Trajectory not found');
    }

    return trajectory;
};

class TrajectoryCatalogService {
    #folders = new CatalogFolderService(CatalogFolderKind.Trajectory);

    async getById(trajectoryId: string, teamId?: string): Promise<TrajectoryRecord> {
        const view = toTrajectoryRecord(await requireTrajectoryWithTeam(trajectoryId, teamId));
        view.frames = await getTrajectoryFrames(trajectoryId);
        return view;
    }

    async getByTeamId(input: GetTrajectoriesByTeamIdInput, page: Page): Promise<Paginated<TrajectoryRecord>> {
        const where: FindOptionsWhere<Trajectory> = { team: input.teamId };
        if (input.folderId === 'root') {
            where.folder = IsNull();
        } else if (input.folderId) {
            where.folder = input.folderId;
        }
        if (input.search) {
            where.name = ILike(`%${escapeLikePattern(input.search)}%`);
        }

        const [trajectories, total] = await Trajectory.findAndCount({
            where,
            ...LISTING_RELATIONS,
            order: { updatedAt: 'DESC' },
            skip: page.offset,
            take: page.limit
        });

        return paginate([await withFrameSummaries(trajectories), total], page);
    }

    async listPublicByTeamId(
        input: ListPublicTeamTrajectoriesInput,
        page: Page
    ): Promise<Paginated<TrajectoryRecord, PublicTeamTrajectoriesMeta>> {
        const team = await Team.findOneBy({ id: input.teamId });
        if (!team) {
            throw ApplicationError.notFound(ErrorCodes.TEAM_NOT_FOUND, 'Team not found');
        }

        const where: FindOptionsWhere<Trajectory> = {
            team: input.teamId,
            isPublic: true
        };
        const search = input.search?.trim();
        if (search) {
            where.name = ILike(`%${escapeLikePattern(search)}%`);
        }

        const [trajectories, total] = await Trajectory.findAndCount({
            where,
            select: PUBLIC_LISTING_SELECTION,
            order: { updatedAt: 'DESC' },
            skip: page.offset,
            take: page.limit
        });

        const teamDiscovery: PublicTeamDiscoveryView = {
            _id: team.id,
            name: team.name
        };

        return paginate(
            [await withFrameSummaries(trajectories), total],
            page,
            { team: teamDiscovery }
        );
    }

    async updateById(input: UpdateTrajectoryByIdInput): Promise<TrajectoryRecord> {
        const trajectory = await requireTrajectoryWithTeam(input.trajectoryId, input.teamId);
        const updated = await Object.assign(trajectory, {
            name: input.name,
            isPublic: input.isPublic
        }).save();

        return toTrajectoryRecord(updated);
    }

    async move(input: MoveTrajectoryInput): Promise<null> {
        const trajectory = await Trajectory.findOneBy({
            id: input.trajectoryId,
            team: input.teamId
        });
        if (!trajectory) {
            throw ApplicationError.notFound(ErrorCodes.RESOURCE_NOT_FOUND, 'Trajectory not found');
        }

        if (input.folderId !== null) {
            const folder = await CatalogFolder.findOneBy({
                id: input.folderId,
                team: input.teamId,
                kind: CatalogFolderKind.Trajectory
            });
            if (!folder) {
                throw ApplicationError.notFound(ErrorCodes.RESOURCE_NOT_FOUND, 'Target Trajectory folder not found');
            }
        }

        trajectory.folder = input.folderId;
        await trajectory.save();
        return null;
    }

    async deleteById(input: { trajectoryId: string; teamId: string; userId?: string }): Promise<{ success: boolean }> {
        const trajectory = await Trajectory.findOneBy({
            id: input.trajectoryId,
            team: input.teamId
        });
        if (!trajectory) {
            throw ApplicationError.notFound(ErrorCodes.TRAJECTORY_NOT_FOUND, 'Trajectory not found');
        }

        const analysisRuntimeTargets = await findRuntimeTargetsByTrajectoryId(input.trajectoryId);
        await trajectory.remove();

        await eventBus.emit('trajectory.deleted', {
            trajectoryId: input.trajectoryId,
            teamId: input.teamId,
            storageClusterId: trajectory.storageClusterId,
            userId: input.userId ?? '',
            trajectoryName: trajectory.name,
            analysisIds: analysisRuntimeTargets.map((target) => target.analysisId),
            analysisComputeClusterIds: [
                ...new Set(
                    analysisRuntimeTargets
                        .map((target) => target.computeClusterId)
                        .filter((value): value is string => Boolean(value))
                )
            ]
        });

        return { success: true };
    }

    async listFolders(teamId: string, query: TrajectoryFolderQuery, page: Page): Promise<Paginated<TrajectoryFolderListingView>> {
        const result = await this.#folders.list(teamId, query, page);
        const summaryByFolder = await this.#summarizeFolders(teamId, result.items.map((folder) => folder._id));

        return paginate([result.items.map((folder) => ({
            ...folder,
            stats: summaryByFolder.get(folder._id)?.stats ?? EMPTY_TRAJECTORY_STATS,
            previewTrajectoryIds: summaryByFolder.get(folder._id)?.previewTrajectoryIds ?? []
        })), result.total], page);
    }

    // Totals each folder's subtree, and picks its most recently edited trajectories that have a preview.
    async #summarizeFolders(teamId: string, folderIds: string[]): Promise<Map<string, FolderSummary>> {
        const subtrees = await this.#folders.subtreeIds(teamId, folderIds);
        const subtreeFolderIds = [...new Set([...subtrees.values()].flat())];
        if (subtreeFolderIds.length === 0) return new Map();

        const trajectories = await Trajectory.find({
            where: {
                team: teamId,
                folder: In(subtreeFolderIds)
            },
            select: {
                id: true,
                folder: true,
                stats: true,
                hasPreview: true,
                updatedAt: true
            },
            order: { updatedAt: 'DESC' }
        });

        const statsByLeafFolder = new Map<string, TrajectoryStats>();
        for (const trajectory of trajectories) {
            if (!trajectory.folder) continue;
            const folderId = String(trajectory.folder);
            statsByLeafFolder.set(
                folderId,
                addTrajectoryStats(statsByLeafFolder.get(folderId) ?? EMPTY_TRAJECTORY_STATS, trajectory.stats)
            );
        }

        const previewed = trajectories.filter((trajectory) => trajectory.hasPreview && trajectory.folder);
        const summaryByFolder = new Map<string, FolderSummary>();
        for (const [folderId, subtreeIds] of subtrees) {
            const subtree = new Set(subtreeIds);
            summaryByFolder.set(folderId, {
                stats: subtreeIds.reduce(
                    (total, subtreeId) => addTrajectoryStats(total, statsByLeafFolder.get(subtreeId)),
                    EMPTY_TRAJECTORY_STATS
                ),
                previewTrajectoryIds: previewed
                    .filter((trajectory) => subtree.has(String(trajectory.folder)))
                    .slice(0, FOLDER_PREVIEW_LIMIT)
                    .map((trajectory) => trajectory.id)
            });
        }

        return summaryByFolder;
    }

    getFolder(teamId: string, folderId: string): Promise<TrajectoryFolderView> {
        return this.#folders.get(teamId, folderId, 'Trajectory folder not found');
    }

    createFolder(
        teamId: string,
        userId: string,
        input: { title: string; parentId?: string | null }
    ): Promise<TrajectoryFolderView> {
        return this.#folders.create(teamId, userId, input);
    }

    async updateFolder(teamId: string, folderId: string, title: string): Promise<TrajectoryFolderView> {
        await this.#folders.require(teamId, folderId, 'Trajectory folder not found');
        return this.#folders.update(teamId, folderId, title);
    }

    async deleteFolder(teamId: string, folderId: string): Promise<null> {
        await this.#folders.require(teamId, folderId, 'Trajectory folder not found');
        await this.#folders.removeTree(teamId, folderId, (id) => this.#deleteTrajectoriesInFolder(teamId, id));
        return null;
    }

    async #deleteTrajectoriesInFolder(teamId: string, folderId: string): Promise<void> {
        const trajectories = await Trajectory.find({
            where: {
                team: teamId,
                folder: folderId
            },
            select: { id: true }
        });

        for (const trajectory of trajectories) {
            await this.deleteById({
                trajectoryId: trajectory.id,
                teamId
            });
        }
    }
}

export default new TrajectoryCatalogService();
