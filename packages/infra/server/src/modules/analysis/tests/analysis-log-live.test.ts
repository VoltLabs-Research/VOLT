import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { createTestApp } from '@pollium/readable/testing/harness';
import { createApp } from '@/app';
import { createTeam, createTeamCluster, createUser } from '@tests/fixtures';
import { signTestToken } from '@modules/auth/guards/authenticate';
import AnalysisEntity from '@modules/analysis/models/Analysis';
import Plugin from '@modules/plugin/models/Plugin';
import Trajectory from '@modules/trajectory/models/Trajectory';
import teamClusterDaemonEventRouter from '@modules/cluster/services/daemon/TeamClusterDaemonEventRouter';
import { TrajectoryStatus } from '@shared/contracts/types/Trajectory';
import { BROWSER_CHANNEL } from '@volt/contracts/modules/socket/gateway';
import { PluginStatus } from '@volt/contracts/modules/plugin/enums';
import type { IWorkflow } from '@volt/contracts/modules/plugin/workflow';

// A frame's stored log lives on its storage cluster, which no daemon serves here.
vi.mock('@modules/analysis/services/AnalysisFrameLogStore', async (importOriginal) => ({
    ...await importOriginal<object>(),
    readStoredFrameLog: async () => null,
    writeStoredFrameLog: async () => undefined
}));

type Frame = { type: string; re?: number; data?: unknown; [field: string]: unknown };

// A tab on the browser channel that answers the frames it was sent, in order.
const openTab = async (address: string, token: string) => {
    const socket = new WebSocket(`${address.replace(/^http/, 'ws')}${BROWSER_CHANNEL}`, token);
    const received: Frame[] = [];
    const waiters: Array<{ match: (frame: Frame) => boolean; resolve: (frame: Frame) => void }> = [];
    socket.onmessage = (event) => {
        const frame = JSON.parse(String(event.data)) as Frame;
        received.push(frame);
        for (const waiter of waiters.splice(0)) {
            if (waiter.match(frame)) waiter.resolve(frame);
            else waiters.push(waiter);
        }
    };
    await new Promise((resolve, reject) => {
        socket.onopen = resolve;
        socket.onerror = reject;
    });

    const next = (match: (frame: Frame) => boolean, timeoutMs = 3000): Promise<Frame> => {
        const seen = received.find(match);
        if (seen) return Promise.resolve(seen);
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error(`no frame matched; got ${received.map((f) => f.type).join(', ')}`)), timeoutMs);
            waiters.push({
                match,
                resolve: (frame) => {
                    clearTimeout(timer);
                    resolve(frame);
                }
            });
        });
    };
    let id = 0;
    const ask = async (frame: Frame): Promise<Frame> => {
        id += 1;
        const re = id;
        socket.send(JSON.stringify({
 ...frame, id: re 
}));
        return next((reply) => reply.re === re);
    };
    return {
 socket, next, ask 
};
};

describe('an analysis log, as a running frame writes it', () => {
    let testApp: Awaited<ReturnType<typeof createTestApp>>;
    let address: string;

    beforeAll(async () => {
        testApp = await createTestApp({
            createApp: () => createApp(),
            schema: process.env.DATABASE_SCHEMA
        });
        address = await testApp.app.listen({
 port: 0, host: '127.0.0.1' 
});
    });

    afterAll(async () => {
        vi.restoreAllMocks();
        await testApp.close();
    });

    // An analysis of a team the owner's tab is subscribed to, with its frame 0 not yet run.
    const analysisOfTab = async () => {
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
 totalFiles: 1, totalSize: 0 
} as Trajectory['stats']
        }).save();
        const analysis = await AnalysisEntity.create({
            plugin: plugin.id,
            pluginDisplayName: 'Polyhedral Template Matching',
            computeClusterId: cluster.id,
            storageClusterId: cluster.id,
            config: {},
            team: team.id,
            trajectory: trajectory.id,
            createdBy: owner.id
        }).save();

        const tab = await openTab(address, await signTestToken(owner.id));
        expect((await tab.ask({
 type: 'subscribe_to_team', teamId: team.id 
})).error).toBeUndefined();

        // What the daemon reports as the frame's plugin writes.
        const report = (text: string) => teamClusterDaemonEventRouter.route({
 teamClusterId: cluster.id, plane: 'events' 
} as never, {
            type: 'analysis-log-chunk',
            analysisId: analysis.id,
            teamId: team.id,
            trajectoryId: trajectory.id,
            jobId: `${analysis.id}-0`,
            timestep: 0,
            segments: [{
 stream: 'stdout', text, occurredAt: new Date().toISOString() 
}]
        } as never);
        return {
 tab, analysis, report 
};
    };

    test('reaches the tab watching the frame as the daemon reports it', async () => {
        const { tab, analysis, report } = await analysisOfTab();
        const joined = await tab.ask({
 type: 'subscribe_to_analysis_log', analysisId: analysis.id, timestep: 0 
});
        expect(joined.error).toBeUndefined();

        await report('frame 0: 42 atoms\n');

        const chunk = await tab.next((frame) => frame.type === 'analysis-log:chunk');
        expect(JSON.stringify(chunk)).toContain('frame 0: 42 atoms');
        tab.socket.close();
    });

    test('gives a tab that read the frame while it was queued what was written before it joined', async () => {
        const { tab, analysis, report } = await analysisOfTab();
        // The tab read the frame's log while it was queued: nothing, and no cursor.
        await report('[Volt] Run plugin binary: running\n');

        const joined = await tab.ask({
 type: 'subscribe_to_analysis_log', analysisId: analysis.id, timestep: 0 
});
        expect(joined.error).toBeUndefined();

        const chunk = await tab.next((frame) => frame.type === 'analysis-log:chunk');
        expect(JSON.stringify(chunk)).toContain('Run plugin binary: running');
        tab.socket.close();
    });
});
