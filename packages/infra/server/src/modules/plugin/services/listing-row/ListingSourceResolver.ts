import AnalysisEntity from '@modules/analysis/models/Analysis';
import { IsNull, Not, type FindOptionsWhere } from 'typeorm';

interface ResolvedListingSource {
    teamClusterId: string;
    analysisId: string;
}

// The cluster holding an analysis's rows, for an analysis of the team asking only.
export const resolveAnalysisCluster = async (analysisId: string, teamId: string): Promise<string | undefined> => {
    const analysis = await AnalysisEntity.findOneBy({
        id: analysisId,
        team: teamId
    });
    return analysis?.computeClusterId ?? undefined;
};

export const resolvePluginListingSource = async (
    input: { pluginId: string; teamId: string; analysisId?: string; trajectoryId?: string }
): Promise<ResolvedListingSource | null> => {
    if (input.analysisId) {
        const teamClusterId = await resolveAnalysisCluster(input.analysisId, input.teamId);

        return teamClusterId
            ? {
                teamClusterId,
                analysisId: input.analysisId
            }
            : null;
    }

    const where: FindOptionsWhere<AnalysisEntity> = {
        plugin: input.pluginId,
        computeClusterId: Not(IsNull())
    };
    if (input.trajectoryId) where.trajectory = input.trajectoryId;
    if (input.teamId) where.team = input.teamId;

    const analysis = await AnalysisEntity.findOneBy(where);

    return analysis?.computeClusterId
        ? {
            teamClusterId: analysis.computeClusterId,
            analysisId: analysis.id
        }
        : null;
};
