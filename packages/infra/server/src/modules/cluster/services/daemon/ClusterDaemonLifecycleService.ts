import daemonAnalysisCompletionService from '@modules/cluster/services/daemon/DaemonAnalysisCompletionService';
import teamClusterInstallManifestService from '@modules/cluster/services/install-manifest/TeamClusterInstallManifestService';
import teamClusterLifecycleService from '@modules/cluster/services/team-cluster/TeamClusterLifecycleService';
import type {
    TeamClusterInstallManifestPortsView,
    TeamClusterInstallManifestView
} from '@modules/cluster/services/install-manifest/TeamClusterInstallManifest';
import type { TeamClusterView } from '@modules/cluster/services/team-cluster/TeamClusterView';
import type { ProcessDaemonJobCompletionOutput, ReportedBy } from '@modules/cluster/contracts/daemon-job-completion';
import { TeamClusterStatus } from '@volt/contracts/modules/cluster/domain';
import type {
    TeamClusterDaemonHeartbeatCommand,
    TeamClusterDaemonLifecycleCommand
} from '@voltstack/daemon-cluster-client';
import type { DaemonJobEvent } from '@volt/contracts/modules/cluster/daemon-events';
import { ClusterDaemonErrors } from '@volt/contracts/modules/cluster/errors';

const TEAM_CLUSTER_STATUSES = new Set<string>(Object.values(TeamClusterStatus));

const isTeamClusterStatus = (status: string): status is TeamClusterStatus => TEAM_CLUSTER_STATUSES.has(status);

export interface ProcessHealthcheckInput {
    teamClusterId: string;
    enrollmentToken: string;
    installedVersion?: string;
}

export interface GenerateInstallManifestInput {
    teamClusterId: string;
    daemonPassword: string;
    installRoot: string;
    ports: TeamClusterInstallManifestPortsView;
}

class ClusterDaemonLifecycleService {
    async processHealthcheck(input: ProcessHealthcheckInput): Promise<{
        teamCluster: TeamClusterView;
        daemonPassword: string;
    }> {
        return teamClusterLifecycleService.processHealthcheck(
            input.teamClusterId,
            input.enrollmentToken,
            input.installedVersion
        );
    }

    async generateInstallManifest(input: GenerateInstallManifestInput): Promise<{
        manifest: TeamClusterInstallManifestView;
    }> {
        return {
            manifest: await teamClusterInstallManifestService.generateInstallManifest(
                input.teamClusterId,
                input.daemonPassword,
                input.installRoot,
                input.ports
            )
        };
    }

    async recordHeartbeat(teamClusterId: string, input: TeamClusterDaemonHeartbeatCommand): Promise<{ teamCluster: TeamClusterView }> {
        return {
            teamCluster: await teamClusterLifecycleService.recordHeartbeat({
                teamClusterId,
                installedVersion: input.installedVersion,
                roleConfig: input.runtime?.roleConfig,
                metrics: input.metrics,
                hostCapabilities: input.hostCapabilities
            })
        };
    }

    async updateLifecycle(teamClusterId: string, input: TeamClusterDaemonLifecycleCommand): Promise<{ teamCluster: TeamClusterView }> {
        if (!isTeamClusterStatus(input.status)) {
            throw ClusterDaemonErrors.LifecycleStatusInvalid(String(input.status));
        }

        if (input.status === TeamClusterStatus.Connected) {
            throw ClusterDaemonErrors.SocketLifecycleOnly();
        }

        if (input.status === TeamClusterStatus.WaitingForConnection) {
            throw ClusterDaemonErrors.LifecycleStatusInvalid();
        }

        return {
            teamCluster: await teamClusterLifecycleService.updateLifecycleStatus(
                teamClusterId,
                input.status,
                input.installedVersion
            )
        };
    }

    async processDaemonJobCompletion(input: ReportedBy<DaemonJobEvent>): Promise<ProcessDaemonJobCompletionOutput> {
        switch (input.type) {
            case 'analysis-stage-status':
                await daemonAnalysisCompletionService.handleAnalysisStageStatus(input);
                break;

            case 'analysis-job-status':
                await daemonAnalysisCompletionService.handleAnalysisJobStatus(input);
                break;

            case 'analysis-job-completion':
                await daemonAnalysisCompletionService.handleJobCompletion(input);
                break;

            case 'trajectory-glb-job-status':
                await daemonAnalysisCompletionService.handleGlbJobStatus(input);
                break;

            case 'artifact-upload-job-status':
                await daemonAnalysisCompletionService.handleArtifactUploadJobStatus(input);
                break;

            case 'trajectory-raster-job-status':
                await daemonAnalysisCompletionService.handleRasterJobStatus(input);
                break;
        }

        return { acknowledged: true };
    }
}

export default new ClusterDaemonLifecycleService();
