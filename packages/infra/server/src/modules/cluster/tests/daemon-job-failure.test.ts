import { beforeEach, describe, expect, test, vi } from 'vitest';
import { request } from '@pollium/readable/testing/request';
import { useVoltApp } from '@tests/app';
import { createTeam, createUser } from '@tests/fixtures';
import AnalysisEntity from '@modules/analysis/models/Analysis';
import analysisExecutionLogService from '@modules/analysis/services/AnalysisExecutionLogService';
import { AnalysisStatus } from '@modules/analysis/contracts/analysis';
import Plugin from '@modules/plugin/models/Plugin';
import Trajectory from '@modules/trajectory/models/Trajectory';
import daemonAnalysisCompletionService from '@modules/cluster/services/daemon/DaemonAnalysisCompletionService';
import teamClusterDaemonEventRouter from '@modules/cluster/services/daemon/TeamClusterDaemonEventRouter';
import {
    buildTeamClusterProps,
    createDaemonPassword,
    createServiceCredentials,
    encryptTeamClusterServices,
    insertTeamCluster
} from '@modules/cluster/services/team-cluster/TeamClusterFactory';
import { TrajectoryStatus } from '@shared/contracts/types/Trajectory';
import { jobsRoutes } from '@volt/contracts/modules/jobs/routes';
import { JobStatus, type TeamJobsSnapshot } from '@volt/contracts/modules/jobs/domain';
import { PluginStatus } from '@volt/contracts/modules/plugin/enums';
import type { ErrorCode } from '@pollium/readable-contracts/errors';
import type { DaemonJobErrors } from '@volt/contracts/modules/cluster/daemon-errors';
import type { AnalysisJobCompletionEvent } from '@volt/contracts/modules/cluster/daemon-events';
import type { IWorkflow } from '@volt/contracts/modules/plugin/workflow';

const WORKER_STOPPED: ErrorCode<typeof DaemonJobErrors> = 'DaemonJob::WorkerStopped';

// A daemon reports a frame that outlived its worker twice as it reports any frame that failed: the
// same completion event, with the code as its error.
describe('a daemon job that outlived its worker twice', () => {
    const ctx = useVoltApp();

    // A frame's log is sealed on the storage cluster, and no daemon serves one here.
    beforeEach(() => {
        vi.spyOn(analysisExecutionLogService, 'sealFrameLog').mockResolvedValue();
    });

    const startAnalysis = async (frames: number) => {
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
                totalFiles: frames,
                totalSize: 0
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
        await daemonAnalysisCompletionService.initializeSession(analysis.id, frames, team.id, trajectory.id);

        const report = (frame: number, error?: string) => teamClusterDaemonEventRouter.route({
            teamClusterId: cluster.id,
            plane: 'events'
        }, {
            type: 'analysis-job-completion',
            jobId: `${analysis.id}-${frame}`,
            name: 'Polyhedral Template Matching',
            analysisId: analysis.id,
            teamId: team.id,
            trajectoryId: trajectory.id,
            timestep: frame * 100,
            success: error === undefined,
            ...(error === undefined ? {} : { error })
        } satisfies AnalysisJobCompletionEvent);

        return {
            owner,
            team,
            analysis,
            report
        };
    };

    const statusOf = async (id: string) => (await AnalysisEntity.findOneByOrFail({ id })).status;

    test('fails its analysis once the other frames are done', async () => {
        const { analysis, report } = await startAnalysis(2);

        await report(0);
        expect(await statusOf(analysis.id)).toBe(AnalysisStatus.Running);

        await report(1, WORKER_STOPPED);
        const finished = await AnalysisEntity.findOneByOrFail({ id: analysis.id });
        expect(finished.status).toBe(AnalysisStatus.Failed);
        expect(finished.finishedAt).not.toBeNull();
    });

    test('shows the frame failed with the code in the team\'s jobs', async () => {
        const { owner, team, analysis, report } = await startAnalysis(1);

        await report(0, WORKER_STOPPED);

        await vi.waitFor(async () => {
            const res = await request(ctx.app, jobsRoutes.list, {
                as: owner.id,
                params: { teamId: team.id }
            });
            expect(res.status).toBe(200);
            const { groups } = res.json<{ data: TeamJobsSnapshot }>().data;
            const jobs = groups.flatMap((group) => group.frameGroups.flatMap((frame) => frame.jobs));
            expect(jobs).toEqual([expect.objectContaining({
                jobId: `${analysis.id}-0`,
                status: JobStatus.Failed,
                error: WORKER_STOPPED
            })]);
        });
        expect(await statusOf(analysis.id)).toBe(AnalysisStatus.Failed);
    });
});
