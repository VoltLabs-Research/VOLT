import SceneArtifact from '@modules/trajectory/models/SceneArtifact';
import { paginate, type Page } from '@shared/persistence/paginate';

import type { Paginated } from '@pollium/readable/http/responses';
import type { FindOptionsWhere } from 'typeorm';
import type {
    ListTeamSceneArtifactsInput,
    ListTrajectorySceneArtifactsInput
} from '@modules/trajectory/services/TrajectoryServiceTypes';

export const SCENE_ARTIFACT_PAGE = {
    defaultLimit: 100,
    maxLimit: 500
};

const RENDERABLE_SCENE_EXPORTERS = new Set(['AtomisticExporter', 'MeshExporter', 'LineExporter']);

const projectRenderableExposures = (artifacts: SceneArtifact[]) => {
    const byExposureId = new Map<string, SceneArtifact>();

    for (const artifact of artifacts) {
        const exposureId = artifact.params.exposureId;
        if (!exposureId) continue;
        if (!artifact.metadata.exporter || !RENDERABLE_SCENE_EXPORTERS.has(artifact.metadata.exporter)) continue;

        const current = byExposureId.get(exposureId);
        if (!current || new Date(artifact.updatedAt).getTime() > new Date(current.updatedAt).getTime()) {
            byExposureId.set(exposureId, artifact);
        }
    }

    return Array.from(byExposureId.entries())
        .map(([exposureId, artifact]) => {
            const metadata = artifact.metadata;
            const exposureName = metadata.exposureName?.trim();
            if (!artifact.plugin || !metadata.pluginId || !exposureName) return null;

            return {
                pluginId: metadata.pluginId,
                analysisId: artifact.analysis ?? undefined,
                exposureId,
                name: exposureName,
                icon: undefined,
                results: 'glb',
                canvas: true,
                raster: false,
                export: {
                    exporter: metadata.exporter,
                    type: metadata.exportType,
                    options: {}
                }
            };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);
};

class SceneArtifactQueryService {
    async listByTrajectory(input: ListTrajectorySceneArtifactsInput, page: Page): Promise<Paginated<unknown>> {
        const where: FindOptionsWhere<SceneArtifact> = { trajectory: input.trajectoryId };
        if (input.sourceType) where.sourceType = input.sourceType;
        if (input.analysisId) where.analysis = input.analysisId;
        if (input.timestep !== undefined) where.timestep = Number(input.timestep);

        // One entry per exposure, out of every artifact the trajectory has: paging the artifacts first
        // would split an exposure across pages and count artifacts instead of exposures.
        if (input.sourceType === 'plugin-exposure' && input.projection === 'renderable-exposures') {
            const exposures = projectRenderableExposures(await SceneArtifact.find({
                where,
                order: { createdAt: 'DESC' }
            }));
            return paginate([exposures.slice(page.offset, page.offset + page.limit), exposures.length], page);
        }

        const [artifacts, total] = await SceneArtifact.findAndCount({
            where,
            order: { createdAt: 'DESC' },
            skip: page.offset,
            take: page.limit
        });

        return paginate([artifacts.map((artifact) => artifact.toJSON()), total], page);
    }

    async listByTeam(input: ListTeamSceneArtifactsInput, page: Page): Promise<Paginated<unknown>> {
        const query = SceneArtifact.createQueryBuilder('artifact')
            .innerJoinAndSelect('artifact.trajectoryRef', 'trajectory')
            .leftJoinAndSelect('trajectory.storageClusterIdRef', 'trajectoryStorageCluster')
            .leftJoinAndSelect('artifact.storageClusterIdRef', 'artifactStorageCluster')
            .select([
                'artifact',
                'trajectory.id',
                'trajectory.name',
                'trajectory.storageClusterId',
                'trajectoryStorageCluster.id',
                'trajectoryStorageCluster.name',
                'artifactStorageCluster.id',
                'artifactStorageCluster.name'
            ])
            .where('trajectory.team = :teamId', { teamId: input.teamId });

        if (input.sourceType) {
            query.andWhere('artifact.sourceType = :sourceType', { sourceType: input.sourceType });
        }
        if (input.analysisId) {
            query.andWhere('artifact.analysis = :analysisId', { analysisId: input.analysisId });
        }
        if (input.timestep !== undefined) {
            query.andWhere('artifact.timestep = :timestep', { timestep: input.timestep });
        }

        const [artifacts, total] = await query
            .orderBy('artifact.updatedAt', 'DESC')
            .addOrderBy('artifact.id', 'DESC')
            .skip(page.offset)
            .take(page.limit)
            .getManyAndCount();

        return paginate([artifacts.map((artifact) => artifact.toJSON()), total], page);
    }
}

export default new SceneArtifactQueryService();
