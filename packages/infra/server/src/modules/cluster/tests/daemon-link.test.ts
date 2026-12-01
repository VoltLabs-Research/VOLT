import { closeGateways } from '@pollium/readable/gateway/Gateway';
import { askReady } from '@pollium/readable-contracts/gateway';
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { useVoltApp } from '@tests/app';
import { createTeam, createUser } from '@tests/fixtures';
import TeamClusterEntity from '@modules/cluster/models/TeamCluster';
import clusterDaemonLifecycleService from '@modules/cluster/services/daemon/ClusterDaemonLifecycleService';
import teamClusterReverseChannelService from '@modules/cluster/services/reverse-channel/TeamClusterReverseChannelService';
import teamClusterDaemonClient from '@modules/cluster/services/team-cluster/TeamClusterDaemonClient';
import teamClusterLifecycleService from '@modules/cluster/services/team-cluster/TeamClusterLifecycleService';
import {
    buildTeamClusterProps,
    createDaemonPassword,
    createServiceCredentials,
    encryptTeamClusterServices,
    insertTeamCluster
} from '@modules/cluster/services/team-cluster/TeamClusterFactory';
import {
    DaemonLink,
    REVERSE_CHANNEL,
    TEAM_CLUSTER_SERVICE_EXPOSURE,
    daemonLinkProtocols,
    daemonLinkUrl,
    type DaemonLinkCommandHandler,
    type TeamClusterDaemonInboundMessage,
    type TeamClusterDaemonSocketChannel
} from '@voltstack/daemon-cluster-client';
import { DaemonCommand } from '@volt/contracts/modules/cluster/daemon-commands';
import { TeamClusterStatus } from '@volt/contracts/modules/cluster/domain';

const CHUNK_BYTES = 64 * 1024;

interface Cluster {
    id: string;
    password: string;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('the cluster daemon link', () => {
    const ctx = useVoltApp();
    const links: DaemonLink[] = [];
    let serverUrl = '';

    beforeAll(async () => {
        await ctx.app.listen({
 port: 0, host: '127.0.0.1' 
});
        serverUrl = `http://127.0.0.1:${(ctx.app.server.address() as AddressInfo).port}`;
    });

    afterEach(async () => {
        for (const link of links.splice(0)) link.close();
        // A daemon's links are released when their sockets close, which the next test must not race.
        await sleep(50);
    });

    const createCluster = async (): Promise<Cluster> => {
        const owner = await createUser();
        const team = await createTeam(owner.id);
        const password = createDaemonPassword();
        const entity = await insertTeamCluster(buildTeamClusterProps({
            name: 'Lab cluster',
            teamId: team.id,
            createdBy: owner.id,
            enrollmentTokenHash: 'unused',
            services: await encryptTeamClusterServices({
 postgres: createServiceCredentials('postgres'), daemon: { password } 
})
        }));
        return {
 id: entity.id, password 
};
    };

    const open = (cluster: Cluster, plane: TeamClusterDaemonSocketChannel = 'control', password = cluster.password): DaemonLink => {
        const link = new DaemonLink({
 serverUrl, teamClusterId: cluster.id, daemonPassword: password, plane 
});
        links.push(link);
        return link;
    };

    const registered = (link: DaemonLink): Promise<void> => new Promise((resolve) => {
        link.onRegistered(() => resolve());
    });

    const connect = async (cluster: Cluster, plane: TeamClusterDaemonSocketChannel = 'control'): Promise<DaemonLink> => {
        const link = open(cluster, plane);
        await registered(link);
        return link;
    };

    const statusOf = async (cluster: Cluster) => (await TeamClusterEntity.findOneByOrFail({ id: cluster.id })).status;

    test('registers a daemon plane and marks its cluster connected', async () => {
        const cluster = await createCluster();

        await connect(cluster);

        expect(teamClusterReverseChannelService.hasDaemonConnection(cluster.id, 'control')).toBe(true);
        expect(await statusOf(cluster)).toBe(TeamClusterStatus.Connected);
    });

    test('refuses a bad password with 4401 and its code, and the link stops', async () => {
        const cluster = await createCluster();

        const socket = new WebSocket(daemonLinkUrl(serverUrl), daemonLinkProtocols({
            teamClusterId: cluster.id,
            daemonPassword: 'not-the-password',
            plane: 'control'
        }));
        const [closed] = await once(socket, 'close') as [CloseEvent];
        expect(closed.code).toBe(4401);
        expect(closed.reason).toBe('ClusterDaemon::Unauthorized');

        const link = open(cluster, 'control', 'not-the-password');
        const refusal = await new Promise<string>((resolve) => link.onRefused(resolve));
        expect(refusal).toBe('ClusterDaemon::Unauthorized');
        expect(link.registered).toBe(false);
        expect(teamClusterReverseChannelService.hasDaemonConnection(cluster.id, 'control')).toBe(false);
    });

    test('closes a plane it could not take, and binds it when the daemon connects again', async () => {
        const cluster = await createCluster();
        vi.spyOn(teamClusterLifecycleService, 'markDaemonConnected').mockRejectedValueOnce(new Error('database down'));

        const socket = new WebSocket(askReady(daemonLinkUrl(serverUrl)), daemonLinkProtocols({
            teamClusterId: cluster.id,
            daemonPassword: cluster.password,
            plane: 'control'
        }));
        const frames: unknown[] = [];
        socket.addEventListener('message', (event) => frames.push(JSON.parse(String(event.data))));
        const [closed] = await once(socket, 'close') as [CloseEvent];

        expect(closed.code).toBe(1011);
        expect(frames).not.toContainEqual({ ready: true });
        expect(teamClusterReverseChannelService.hasDaemonConnection(cluster.id, 'control')).toBe(false);

        await connect(cluster);
        expect(teamClusterReverseChannelService.hasDaemonConnection(cluster.id, 'control')).toBe(true);
    });

    test('refuses an offer that carries no credentials', async () => {
        const socket = new WebSocket(daemonLinkUrl(serverUrl), ['volt-daemon.v1']);
        const [closed] = await once(socket, 'close') as [CloseEvent];

        expect(closed.code).toBe(4401);
        expect(closed.reason).toBe('ClusterDaemon::Unauthorized');
    });

    test('carries a command from the server to the daemon and its answer back', async () => {
        const cluster = await createCluster();
        const link = await connect(cluster);
        const echo: DaemonLinkCommandHandler = async (request) => ({
            answer: {
 ok: true, status: 200, data: {
 command: request.command, payload: request.payload 
} 
}
        });
        link.answerCommands(echo);

        const result = await teamClusterDaemonClient.command<{ command: string; payload: { jobId: string } }>(
            cluster.id,
            DaemonCommand.RuntimeQueuesSnapshot,
            { jobId: 'j1' }
        );

        expect(result.command).toBe(DaemonCommand.RuntimeQueuesSnapshot);
        expect(result.payload.jobId).toBe('j1');
    });

    test('times a command out when the daemon does not answer', async () => {
        const cluster = await createCluster();
        const link = await connect(cluster);
        link.answerCommands(() => new Promise(() => undefined));

        await expect(teamClusterReverseChannelService.command(cluster.id, {
            command: DaemonCommand.RuntimeQueuesSnapshot,
            responseType: REVERSE_CHANNEL.ResponseType.Json
        }, { timeoutMs: 100 })).rejects.toThrow('Gateway::Timeout');
    });

    test('answers a daemon command, refuses an unknown one, and times out a slow one', async () => {
        const cluster = await createCluster();
        const link = await connect(cluster);

        const config = await link.request<{ queueConcurrency: unknown }>(DaemonCommand.RuntimeConfigGet, {});
        expect(config.queueConcurrency).toBeDefined();

        await expect(link.request('runtime.unknown', {})).rejects.toThrow('Gateway::UnknownMessageType');

        vi.spyOn(clusterDaemonLifecycleService, 'updateLifecycle').mockReturnValue(new Promise(() => undefined));
        await expect(link.request(DaemonCommand.RuntimeLifecycle, {
            status: TeamClusterStatus.Updating
        }, 100)).rejects.toThrow('Gateway::Timeout');
    });

    test('applies a lifecycle report to the cluster the link signed in as', async () => {
        const cluster = await createCluster();
        const other = await createCluster();
        const link = await connect(cluster);

        await link.request(DaemonCommand.RuntimeLifecycle, { status: TeamClusterStatus.Updating });

        expect(await statusOf(cluster)).toBe(TeamClusterStatus.Updating);
        expect(await statusOf(other)).not.toBe(TeamClusterStatus.Updating);
    });

    test('records a heartbeat event for the cluster the link signed in as', async () => {
        const cluster = await createCluster();
        const link = await connect(cluster, 'heartbeat');

        link.send({
 type: 'event', event: {
 type: 'runtime-heartbeat', installedVersion: '9.9.9' 
} 
});

        await vi.waitFor(async () => {
            const entity = await TeamClusterEntity.findOneByOrFail({ id: cluster.id });
            expect(entity.lastHeartbeatAt).not.toBeNull();
            expect(entity.installedVersion).toBe('9.9.9');
        });
    });

    test('ignores an exposure snapshot that names another cluster', async () => {
        const cluster = await createCluster();
        const link = await connect(cluster, 'events');
        const replace = vi.spyOn(teamClusterReverseChannelService, 'replaceExposures');
        const exposure = (teamClusterId: string) => ({
            id: 'daemon:object-gateway',
            teamClusterId,
            teamId: teamClusterId,
            sourceKind: TEAM_CLUSTER_SERVICE_EXPOSURE.SourceKind.Daemon,
            exposureName: 'object-gateway',
            accessModes: [TEAM_CLUSTER_SERVICE_EXPOSURE.AccessMode.Http],
            targetHost: '127.0.0.1',
            targetPort: 1,
            status: TEAM_CLUSTER_SERVICE_EXPOSURE.Status.Active,
            labels: {}
        });

        link.send({
 type: 'event', event: {
 type: 'exposure-snapshot', exposures: [exposure('0123456789abcdef01234567')] 
} 
});
        link.send({
 type: 'event', event: {
 type: 'exposure-snapshot', exposures: [exposure(cluster.id)] 
} 
});

        await vi.waitFor(() => expect(replace).toHaveBeenCalledTimes(1));
        expect(replace).toHaveBeenCalledWith(cluster.id, [exposure(cluster.id)]);
    });

    test('relays a daemon refusal as a 502 whose detail is the daemon code', async () => {
        const cluster = await createCluster();
        const link = await connect(cluster);
        link.answerCommands(async () => ({
 answer: {
 ok: false, status: 422, error: 'Filter::EmptyResult' 
} 
}));

        const failure = await teamClusterDaemonClient.command(cluster.id, DaemonCommand.RuntimeQueuesSnapshot).catch((error: unknown) => error);

        expect(failure).toMatchObject({
            message: 'TeamCluster::DaemonRequestFailed:Filter::EmptyResult',
            statusCode: 502,
            upstreamStatus: 422
        });
    });

    test('returns a buffer answer as the frame bytes', async () => {
        const cluster = await createCluster();
        const link = await connect(cluster);
        const body = Uint8Array.from([0, 1, 2, 250, 255]);
        link.answerCommands(async () => ({
 answer: {
 ok: true, status: 200 
}, body 
}));

        const received = await teamClusterDaemonClient.commandBuffer(cluster.id, DaemonCommand.RemoteExplorerDownload, {});

        expect(new Uint8Array(received)).toEqual(body);
    });

    test('streams an answer and holds the daemon back while the reader is slow', async () => {
        const cluster = await createCluster();
        const link = await connect(cluster);
        const total = 64;
        let produced = 0;
        const chunks = async function* () {
            for (let index = 0; index < total; index += 1) {
                produced += 1;
                yield new Uint8Array(CHUNK_BYTES).fill(index);
            }
        };
        link.answerCommands(async (request) => {
            setImmediate(() => void link.sendStream(request.streamId!, chunks()));
            return {
 answer: {
 ok: true, status: 200, headers: { 'content-type': 'application/octet-stream' } 
} 
};
        });

        const attachment = await teamClusterReverseChannelService.openCommandStream(cluster.id, {
            command: DaemonCommand.RemoteExplorerDownload,
            responseType: REVERSE_CHANNEL.ResponseType.Stream
        });
        expect(attachment.headers['content-type']).toBe('application/octet-stream');

        // Nobody reads yet: the daemon stops after its 1 MiB window and the stream's 256 KiB buffer.
        await sleep(300);
        expect(produced).toBeLessThan(total / 2);
        const stalledAt = produced;
        await sleep(200);
        expect(produced).toBe(stalledAt);

        const received: Buffer[] = [];
        for await (const chunk of attachment.stream) received.push(chunk as Buffer);
        const all = Buffer.concat(received);

        expect(produced).toBe(total);
        expect(all.byteLength).toBe(total * CHUNK_BYTES);
        expect(all[all.byteLength - 1]).toBe(total - 1);
    });

    test('runs a tunnel both ways and holds the writer to the drain window', async () => {
        const cluster = await createCluster();
        const link = await connect(cluster);
        const drains: number[] = [];
        let withheld: number[] = [];
        let holdDrains = true;
        let received = 0;
        let sessionId = '';

        link.onMessage((message: TeamClusterDaemonInboundMessage) => {
            if (message.type === 'tunnel-open') {
                sessionId = message.sessionId;
                link.send({
 type: 'tunnel-state', sessionId: message.sessionId, status: 'open' 
});
                return;
            }
            if (message.type === 'tunnel-drain') {
                drains.push(message.sequence);
                return;
            }
            if (message.type !== 'tunnel-data') return;

            received += message.chunk.byteLength;
            if (message.sequence === 1) {
                link.send({
 type: 'tunnel-data', sessionId: message.sessionId, chunk: message.chunk.slice(0, 4), isBinary: true, sequence: 1, requiresAck: true 
});
            }
            if (holdDrains) {
                withheld.push(message.sequence!);
                return;
            }
            link.send({
 type: 'tunnel-drain', sessionId: message.sessionId, sequence: message.sequence! 
});
        });

        const tunnel = await teamClusterDaemonClient.openTunnel(cluster.id, {
            targetHost: '127.0.0.1',
            targetPort: 9,
            accessMode: TEAM_CLUSTER_SERVICE_EXPOSURE.AccessMode.Tcp
        });

        const echoed = new Promise<Buffer>((resolve) => tunnel.once('data', resolve));
        let written = 0;
        const megabyte = Buffer.alloc(1024 * 1024, 7);
        for (let index = 0; index < 10; index += 1) {
            tunnel.write(megabyte, () => {
                written += 1;
            });
        }

        await vi.waitFor(() => expect(received).toBeGreaterThanOrEqual(9 * megabyte.byteLength));
        await sleep(100);
        // The ninth megabyte takes the daemon past its 8 MiB window, so it is not acknowledged.
        expect(written).toBe(8);

        holdDrains = false;
        for (const sequence of withheld) {
            link.send({
 type: 'tunnel-drain', sessionId, sequence 
});
        }
        withheld = [];

        await vi.waitFor(() => expect(written).toBe(10));
        expect((await echoed).byteLength).toBe(4);
        await vi.waitFor(() => expect(drains).toContain(1));
        tunnel.destroy();
    });

    test('serves commands from the newest connection of a plane', async () => {
        const cluster = await createCluster();
        const older = await connect(cluster);
        older.answerCommands(async () => ({
 answer: {
 ok: true, status: 200, data: 'older' 
} 
}));
        const newer = await connect(cluster);
        newer.answerCommands(async () => ({
 answer: {
 ok: true, status: 200, data: 'newer' 
} 
}));

        expect(await teamClusterDaemonClient.command(cluster.id, DaemonCommand.RuntimeQueuesSnapshot)).toBe('newer');

        // The superseded connection closing leaves the newer one in place.
        older.close();
        await sleep(200);
        expect(teamClusterReverseChannelService.hasDaemonConnection(cluster.id, 'control')).toBe(true);
        expect(await teamClusterDaemonClient.command(cluster.id, DaemonCommand.RuntimeQueuesSnapshot)).toBe('newer');
    });

    test('waits for a daemon that is reconnecting before it fails a command', async () => {
        const cluster = await createCluster();

        const command = teamClusterDaemonClient.command(cluster.id, DaemonCommand.RuntimeQueuesSnapshot);
        await sleep(100);
        const link = open(cluster);
        link.answerCommands(async () => ({
 answer: {
 ok: true, status: 200, data: 'late' 
} 
}));

        expect(await command).toBe('late');
    });

    // Last: it shuts the gateways of the app this file shares.
    test('closes daemon connections with 1001 when the server stops', async () => {
        const cluster = await createCluster();
        const socket = new WebSocket(askReady(daemonLinkUrl(serverUrl)), daemonLinkProtocols({
            teamClusterId: cluster.id,
            daemonPassword: cluster.password,
            plane: 'events'
        }));
        await once(socket, 'message');

        const closing = once(socket, 'close') as Promise<[CloseEvent]>;
        await closeGateways(ctx.app);
        const [closed] = await closing;

        expect(closed.code).toBe(1001);
    });
});
