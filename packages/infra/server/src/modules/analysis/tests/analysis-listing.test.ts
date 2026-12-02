import { describe, expect, test } from 'vitest';
import { request } from '@pollium/readable/testing/request';
import { useVoltApp } from '@tests/app';
import { createTeam, createTeamCluster, createUser } from '@tests/fixtures';
import AnalysisEntity from '@modules/analysis/models/Analysis';
import Plugin from '@modules/plugin/models/Plugin';
import Trajectory from '@modules/trajectory/models/Trajectory';
import { TrajectoryStatus } from '@shared/contracts/types/Trajectory';
import { analysisRoutes } from '@volt/contracts/modules/analysis/routes';
import { PluginStatus } from '@volt/contracts/modules/plugin/enums';
import type { IWorkflow } from '@volt/contracts/modules/plugin/workflow';

describe('analysis listing', () => {
    const ctx = useVoltApp();

    // The list selects the names of related rows; one analysis has no compute cluster, so a count
    // over the selected columns rather than the rows would miss it.
    test('a page smaller than the list still counts the whole list', async () => {
        const owner = await createUser();
        const team = await createTeam(owner.id);
        const cluster = await createTeamCluster(team.id, owner.id);
        const plugin = await Plugin.create({
            team: team.id,
            workflow: {} as IWorkflow,
            status: PluginStatus.PUBLISHED
        }).save();
        const trajectory = await Trajectory.create({
            name: 'Cu FCC',
            team: team.id,
            folder: null,
            storageClusterId: cluster.id,
            createdBy: owner.id,
            status: TrajectoryStatus.Completed,
            isPublic: false,
            hasPreview: false,
            stats: {
                totalFiles: 1,
                totalSize: 0
            } as Trajectory['stats']
        }).save();
        for (const computeClusterId of [cluster.id, cluster.id, null]) {
            await AnalysisEntity.create({
                plugin: plugin.id,
                pluginDisplayName: 'Polyhedral Template Matching',
                computeClusterId,
                storageClusterId: cluster.id,
                config: {},
                team: team.id,
                trajectory: trajectory.id,
                createdBy: owner.id
            }).save();
        }

        for (const [limit, offset] of [[2, 0], [1, 1], [10, 0]]) {
            const res = await request(ctx.app, analysisRoutes.listByTeamId, {
                as: owner.id,
                params: { teamId: team.id },
                query: {
                    limit,
                    offset
                }
            });
            expect(res.status).toBe(200);
            expect(res.json<{ meta: { total: number } }>().meta.total).toBe(3);
        }
    });
});
