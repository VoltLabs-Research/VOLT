import { describe, expect, test } from 'vitest';
import { request } from '@pollium/readable/testing/request';
import { useVoltApp } from '@tests/app';
import Trajectory from '@modules/trajectory/models/Trajectory';
import { TrajectoryStatus } from '@shared/contracts/types/Trajectory';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import { createTeam, createUser } from '@tests/fixtures';
import {
    buildTeamClusterProps,
    createDaemonPassword,
    createServiceCredentials,
    encryptTeamClusterServices,
    insertTeamCluster
} from '@modules/cluster/services/team-cluster/TeamClusterFactory';

describe('trajectory listing', () => {
    const ctx = useVoltApp();

    test('a page smaller than the list still counts the whole list', async () => {
        const owner = await createUser();
        const team = await createTeam(owner.id);
        const cluster = await insertTeamCluster(buildTeamClusterProps({
            name: 'Lab cluster',
            teamId: team.id,
            createdBy: owner.id,
            enrollmentTokenHash: 'unused',
            services: await encryptTeamClusterServices({
                postgres: createServiceCredentials('postgres'),
                daemon: { password: createDaemonPassword() }
            })
        }));
        for (const name of ['a', 'b', 'c']) {
            await Trajectory.create({
                name,
                team: team.id,
                folder: null,
                storageClusterId: cluster.id,
                createdBy: owner.id,
                status: TrajectoryStatus.Completed,
                isPublic: false,
                hasPreview: false,
                stats: {
                    totalFiles: 0,
                    totalSize: 0
                } as Trajectory['stats']
            }).save();
        }

        const { LISTING_RELATIONS } = await import('@modules/trajectory/services/trajectory/trajectory-record');
        const where = { team: team.id };
        for (const [limit, offset] of [[2, 0], [1, 1], [10, 0]]) {
            const res = await request(ctx.app, trajectoryRoutes.list, {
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
