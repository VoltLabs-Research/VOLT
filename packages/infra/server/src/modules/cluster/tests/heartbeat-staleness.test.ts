import { describe, expect, test } from 'vitest';
import { useVoltApp } from '@tests/app';
import { createTeam, createUser } from '@tests/fixtures';
import TeamClusterEntity from '@modules/cluster/models/TeamCluster';
import clusterDaemonLifecycleService from '@modules/cluster/services/daemon/ClusterDaemonLifecycleService';
import teamClusterHeartbeatMonitor from '@modules/cluster/services/team-cluster/TeamClusterHeartbeatMonitor';
import {
    buildTeamClusterProps,
    createDaemonPassword,
    createServiceCredentials,
    encryptTeamClusterServices,
    insertTeamCluster
} from '@modules/cluster/services/team-cluster/TeamClusterFactory';
import { TeamClusterStatus } from '@volt/contracts/modules/cluster/domain';

// TEAM_CLUSTER_DAEMON_DISCONNECT_GRACE_MS's default.
const GRACE_MS = 60_000;

// Rows as a server finds them after a restart: no daemon connection in this process, only what the
// last heartbeat wrote.
describe('the heartbeat staleness sweep', () => {
    useVoltApp();

    const createCluster = async (status: TeamClusterStatus, heartbeatAgoMs: number) => {
        const owner = await createUser();
        const team = await createTeam(owner.id);
        const entity = await insertTeamCluster(buildTeamClusterProps({
            name: 'Lab cluster',
            teamId: team.id,
            createdBy: owner.id,
            enrollmentTokenHash: 'unused',
            services: await encryptTeamClusterServices({
                postgres: createServiceCredentials('postgres'),
                daemon: { password: createDaemonPassword() }
            })
        }));
        await TeamClusterEntity.update({ id: entity.id }, {
            status,
            lastHeartbeatAt: new Date(Date.now() - heartbeatAgoMs),
            lastDisconnectAt: null
        });
        return entity.id;
    };

    const read = (id: string) => TeamClusterEntity.findOneByOrFail({ id });

    test('marks a connected cluster whose daemon stopped beating disconnected', async () => {
        const id = await createCluster(TeamClusterStatus.Connected, GRACE_MS + 5_000);

        await teamClusterHeartbeatMonitor.runSweep();

        const cluster = await read(id);
        expect(cluster.status).toBe(TeamClusterStatus.Disconnected);
        expect(cluster.lastDisconnectAt).not.toBeNull();
    });

    test('leaves a cluster whose last beat is within the grace connected', async () => {
        const id = await createCluster(TeamClusterStatus.Connected, GRACE_MS - 20_000);

        await teamClusterHeartbeatMonitor.runSweep();

        expect((await read(id)).status).toBe(TeamClusterStatus.Connected);
    });

    test('keeps a deleting cluster deleting and records when its daemon went quiet', async () => {
        const id = await createCluster(TeamClusterStatus.Deleting, GRACE_MS + 5_000);

        await teamClusterHeartbeatMonitor.runSweep();

        const cluster = await read(id);
        expect(cluster.status).toBe(TeamClusterStatus.Deleting);
        expect(cluster.lastDisconnectAt).not.toBeNull();
    });

    test('stamps the disconnect once, not on every sweep', async () => {
        const id = await createCluster(TeamClusterStatus.Updating, GRACE_MS + 5_000);

        await teamClusterHeartbeatMonitor.runSweep();
        const first = (await read(id)).lastDisconnectAt;
        await teamClusterHeartbeatMonitor.runSweep();

        expect((await read(id)).lastDisconnectAt).toEqual(first);
    });

    test('takes a cluster back to connected when its late daemon beats again', async () => {
        const id = await createCluster(TeamClusterStatus.Connected, GRACE_MS + 5_000);
        await teamClusterHeartbeatMonitor.runSweep();

        await clusterDaemonLifecycleService.recordHeartbeat(id, {});

        const cluster = await read(id);
        expect(cluster.status).toBe(TeamClusterStatus.Connected);
        expect(cluster.lastDisconnectAt).toBeNull();
    });
});
