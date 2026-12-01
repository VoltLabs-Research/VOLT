import typia from 'typia';
import AIToolController from '@shared/ai/AIToolController';
import { AITool, AIToolAccess } from '@shared/ai/tool';
import type { AIToolScope } from '@shared/contracts/types/AiToolScope';
import { parsePagination } from '@pollium/readable/http/params';
import clusterService, { CLUSTER_TRANSFER_JOB_PAGE, TEAM_CLUSTER_PAGE } from '@modules/cluster/services/core/ClusterService';
import clusterDaemonLifecycleService from '@modules/cluster/services/daemon/ClusterDaemonLifecycleService';
import clusterRemoteExplorerService from '@modules/cluster/services/remote-explorer/ClusterRemoteExplorerService';
import clusterRuntimeSettingsService from '@modules/cluster/services/core/ClusterRuntimeSettingsService';
import type {
    ClusterRefInput,
    GenerateClusterInstallManifestInput,
    ListClusterTransferJobsInput,
    ListClustersInput,
    ListRemoteClusterFilesInput,
    UpdateClusterQueueConcurrencyInput,
    UpdateClusterRoleInput
} from '@volt/contracts/modules/cluster/ai-tools';
import { TeamArea } from '@volt/contracts/modules/team/access';

export default class ClusterAIToolController extends AIToolController {
    @AITool({
        name: 'list_clusters',
        description: 'List the team compute clusters.',
        parameters: typia.llm.parameters<ListClustersInput>(),
        validate: typia.createValidate<ListClustersInput>(),
        access: AIToolAccess.Read,
        area: TeamArea.Cluster
    })
    async listClusters(input: ListClustersInput & AIToolScope) {
        const { total, items: data } = await clusterService.listByTeamId(input.teamId, parsePagination({
            page: input.page ?? 1,
            limit: input.limit ?? 50
        }, TEAM_CLUSTER_PAGE), input.search);
        return {
            summary: `Found ${total} clusters.`,
            data
        };
    }

    @AITool({
        name: 'get_cluster',
        description: 'Get detailed information about a specific cluster.',
        parameters: typia.llm.parameters<ClusterRefInput>(),
        validate: typia.createValidate<ClusterRefInput>(),
        access: AIToolAccess.Read,
        area: TeamArea.Cluster
    })
    async getCluster(input: ClusterRefInput & AIToolScope) {
        const { teamCluster } = await clusterService.getById(input);
        return {
            summary: `Cluster "${teamCluster.name}" is ${teamCluster.status}.`,
            data: teamCluster
        };
    }

    @AITool({
        name: 'get_cluster_health_summary',
        description: 'Summarize a cluster\'s health: connectivity status, installed version, heartbeat, capabilities, and live queue runtime.',
        parameters: typia.llm.parameters<ClusterRefInput>(),
        validate: typia.createValidate<ClusterRefInput>(),
        access: AIToolAccess.Read,
        area: TeamArea.Cluster
    })
    async getClusterHealthSummary(input: ClusterRefInput & AIToolScope) {
        const [{ teamCluster }, snapshot] = await Promise.all([
            clusterService.getById(input),
            clusterRuntimeSettingsService.getRuntimeSnapshot(input)
        ]);

        return {
            summary: `Cluster "${teamCluster.name}" is ${teamCluster.status} with ${snapshot.daemonQueues.length} live daemon queue(s).`,
            data: {
                teamClusterId: teamCluster._id,
                name: teamCluster.name,
                status: teamCluster.status,
                installedVersion: teamCluster.installedVersion,
                lastHeartbeatAt: teamCluster.lastHeartbeatAt,
                lastDisconnectAt: teamCluster.lastDisconnectAt,
                effectiveCapabilities: teamCluster.effectiveCapabilities,
                runtime: {
                    capturedAt: snapshot.capturedAt,
                    queueConcurrency: snapshot.queueConcurrency,
                    daemonQueues: snapshot.daemonQueues
                }
            }
        };
    }

    @AITool({
        name: 'get_cluster_resource_limits',
        description: 'Get the CPU and memory resource limits for a cluster.',
        parameters: typia.llm.parameters<ClusterRefInput>(),
        validate: typia.createValidate<ClusterRefInput>(),
        access: AIToolAccess.Read,
        area: TeamArea.Cluster
    })
    async getClusterResourceLimits(input: ClusterRefInput & AIToolScope) {
        const { resourceLimits } = await clusterRuntimeSettingsService.getResourceLimits(input);
        return {
            summary: `Cluster limits: ${resourceLimits.maxCpus ?? 'unknown'} CPUs, ${resourceLimits.maxMemoryMB ?? 'unknown'} MB.`,
            data: resourceLimits
        };
    }

    @AITool({
        name: 'get_cluster_runtime_snapshot',
        description: 'Get the live queue runtime snapshot for a cluster.',
        parameters: typia.llm.parameters<ClusterRefInput>(),
        validate: typia.createValidate<ClusterRefInput>(),
        access: AIToolAccess.Read,
        area: TeamArea.Cluster
    })
    async getClusterRuntimeSnapshot(input: ClusterRefInput & AIToolScope) {
        const snapshot = await clusterRuntimeSettingsService.getRuntimeSnapshot(input);
        return {
            summary: `Captured ${snapshot.daemonQueues.length} daemon queues at ${snapshot.capturedAt}.`,
            data: snapshot
        };
    }

    @AITool({
        name: 'list_cluster_transfer_jobs',
        description: 'List data transfer jobs for a cluster.',
        parameters: typia.llm.parameters<ListClusterTransferJobsInput>(),
        validate: typia.createValidate<ListClusterTransferJobsInput>(),
        access: AIToolAccess.Read,
        area: TeamArea.Cluster
    })
    async listClusterTransferJobs(input: ListClusterTransferJobsInput & AIToolScope) {
        const { total, items: data } = await clusterService.listTransferJobs({
            teamId: input.teamId,
            teamClusterId: input.teamClusterId,
            state: input.state
        }, parsePagination({
            page: input.page ?? 1,
            limit: input.limit ?? 50
        }, CLUSTER_TRANSFER_JOB_PAGE));
        return {
            summary: `Found ${total} transfer jobs.`,
            data
        };
    }

    @AITool({
        name: 'list_remote_cluster_files',
        description: 'List the entries at a path inside a cluster\'s remote storage target (the object store or daemon tables). Requires an active password-confirmed remote-access session id.',
        parameters: typia.llm.parameters<ListRemoteClusterFilesInput>(),
        validate: typia.createValidate<ListRemoteClusterFilesInput>(),
        access: AIToolAccess.Read,
        area: TeamArea.Team
    })
    async listRemoteClusterFiles(input: ListRemoteClusterFilesInput & AIToolScope) {
        const result = await clusterRemoteExplorerService.listRemoteExplorerEntries(input);
        return {
            summary: `Found ${result.entries.length} entr${result.entries.length === 1 ? 'y' : 'ies'} at "${result.path || '/'}" in ${result.target}.`,
            data: result
        };
    }

    @AITool({
        name: 'update_cluster_role',
        description: 'Update the desired role of a cluster.',
        parameters: typia.llm.parameters<UpdateClusterRoleInput>(),
        validate: typia.createValidate<UpdateClusterRoleInput>(),
        access: AIToolAccess.Write,
        area: TeamArea.Cluster
    })
    async updateClusterRole(input: UpdateClusterRoleInput & AIToolScope) {
        return clusterRuntimeSettingsService.updateRole(input);
    }

    @AITool({
        name: 'update_cluster_queue_concurrency',
        description: 'Update the queue concurrency and scope limits of a cluster.',
        parameters: typia.llm.parameters<UpdateClusterQueueConcurrencyInput>(),
        validate: typia.createValidate<UpdateClusterQueueConcurrencyInput>(),
        access: AIToolAccess.Write,
        area: TeamArea.Cluster
    })
    async updateClusterQueueConcurrency(input: UpdateClusterQueueConcurrencyInput & AIToolScope) {
        return clusterRuntimeSettingsService.updateQueueConcurrency(input);
    }

    @AITool({
        name: 'generate_cluster_install_manifest',
        description: 'Generate the Docker Compose enrollment install manifest (files + pinned images) a user runs on their machine to bring a cluster online.',
        parameters: typia.llm.parameters<GenerateClusterInstallManifestInput>(),
        validate: typia.createValidate<GenerateClusterInstallManifestInput>(),
        // A write, as its HTTP twin is, so only an Owner gets it; it changes nothing worth asking about.
        access: AIToolAccess.Write,
        approval: false,
        area: TeamArea.Cluster
    })
    async generateClusterInstallManifest(input: GenerateClusterInstallManifestInput) {
        const { manifest } = await clusterDaemonLifecycleService.generateInstallManifest(input);
        return {
            summary: `Generated install manifest v${manifest.manifestVersion} (${manifest.files.length} files) for project "${manifest.composeProjectName}".`,
            data: manifest
        };
    }

    @AITool({
        name: 'regenerate_cluster_token',
        description: 'Rotate a cluster\'s enrollment token. Only valid while the cluster is waiting for connection or disconnected.',
        parameters: typia.llm.parameters<ClusterRefInput>(),
        validate: typia.createValidate<ClusterRefInput>(),
        access: AIToolAccess.Write,
        area: TeamArea.Cluster
    })
    async regenerateClusterToken(input: ClusterRefInput & AIToolScope) {
        const { enrollmentToken } = await clusterService.regenerateEnrollmentToken(input);
        return {
            summary: 'Cluster enrollment token regenerated.',
            data: { enrollmentToken }
        };
    }

}
