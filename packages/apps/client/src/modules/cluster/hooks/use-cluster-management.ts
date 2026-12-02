import { deleteClusterDescription } from '@/modules/cluster/utils/delete-cluster-description';
import { useClusterStore } from '@/modules/cluster/store/use-cluster-store';
import { useTeamClusters } from '@/modules/cluster/hooks/team-cluster/queries';
import { clusterCopy } from '@/modules/cluster/i18n/errors';
import { isTeamClusterWaiting } from '@/modules/cluster/utils/is-team-cluster-waiting';
import { resolveSelectedClusterId } from '@/modules/cluster/utils/resolve-selected-cluster-id';
import { showPromise } from '@/shared/ui/hooks/toast';
import { useSelectedTeamId } from '@/modules/team/hooks/team/use-selected-team';
import { teamClusterRoutes } from '@volt/contracts/modules/cluster/routes';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { useMemo } from 'react';
import type { TeamClusterRole } from '@volt/contracts/modules/cluster/domain';
import type { CreateTeamClusterTransferRequestResponse, DeleteTeamClusterResponse, TeamClusterQueueConcurrency, TeamClusterQueueScopeLimits } from '@volt/contracts/modules/cluster/domain';

interface ClusterCreateToastOptions {
    loading: { title: string };
    success: { title: string };
    error: { title: string };
}

const CREATE_CLUSTER_TOAST_OPTIONS: ClusterCreateToastOptions = {
    loading: { title: 'Creating cluster...' },
    success: { title: 'Cluster created' },
    error: { title: 'Failed to create cluster' }
};

const DELETE_CLUSTER_TOAST_OPTIONS = {
    loading: { title: 'Deleting cluster...' },
    success: (result: DeleteTeamClusterResponse) => ({
        title: result.deleted ? 'Cluster deleted' : 'Remote uninstall requested',
        description: deleteClusterDescription(result)
    }),
    error: { title: 'Failed to delete cluster' }
};

const UPDATE_QUEUE_CONCURRENCY_TOAST_OPTIONS: ClusterCreateToastOptions = {
    loading: { title: 'Saving queue settings...' },
    success: { title: 'Queue settings saved' },
    error: { title: 'Failed to save queue settings' }
};

const UPDATE_CLUSTER_ROLE_TOAST_OPTIONS: ClusterCreateToastOptions = {
    loading: { title: 'Saving cluster role...' },
    success: { title: 'Cluster role saved' },
    error: { title: 'Failed to save cluster role' }
};

const CREATE_CLUSTER_TRANSFER_TOAST_OPTIONS = {
    loading: { title: 'Queueing transfer jobs...' },
    success: (result: CreateTeamClusterTransferRequestResponse) => ({
        title: result.requestedJobs.length === 1 ? 'Transfer job queued' : 'Transfer jobs queued',
        description: result.requestedJobs.length === 1
            ? 'Queued 1 transfer job for this cluster.'
            : `Queued ${result.requestedJobs.length} transfer jobs for this cluster.`
    }),
    error: { title: 'Failed to queue transfer jobs' }
};

const WAITING_POLL_MS = 5000;

const useClusterManagement = () => {
    const selectedTeamId = useSelectedTeamId();
    const selectedClusterId = useClusterStore((state) => state.selectedClusterId);
    const setSelectedClusterId = useClusterStore((state) => state.setSelectedClusterId);

    // A cluster waiting for its daemon is polled until it connects; a hidden tab waits.
    const teamClustersQuery = useTeamClusters(selectedTeamId, {
        pollMs: (page) => page?.items.some((cluster) => isTeamClusterWaiting(cluster.status)) ? WAITING_POLL_MS : false
    });
    // Each of these is on the clusters' branch, so its answer refreshes the team's clusters.
    const createMutation = useMutation(teamClusterRoutes.create);
    const deleteMutation = useMutation(teamClusterRoutes.deleteById);
    const updateQueueConcurrencyMutation = useMutation(teamClusterRoutes.updateQueueConcurrency);
    const updateRoleMutation = useMutation(teamClusterRoutes.updateRole);
    const createTransferRequestMutation = useMutation(teamClusterRoutes.createTransferRequest);

    const teamClusters = teamClustersQuery.data?.items;
    const clusters = useMemo(() => teamClusters ?? [], [teamClusters]);
    const resolvedSelectedClusterId = useMemo(() => {
        return resolveSelectedClusterId(selectedClusterId, clusters);
    }, [clusters, selectedClusterId]);

    // Every action here is reached only with a team selected; a missing one is a bug worth naming.
    const requireSelectedTeamId = (): string => {
        if (!selectedTeamId) {
            throw new Error('No team selected');
        }

        return selectedTeamId;
    };

    const createCluster = async (name: string) => {
        const result = await showPromise(createMutation.run({
            path: { teamId: requireSelectedTeamId() },
            body: { name }
        }), { ...CREATE_CLUSTER_TOAST_OPTIONS, copy: clusterCopy });

        setSelectedClusterId(result.teamCluster._id);
        return result;
    };

    const deleteCluster = async (teamClusterId: string, password: string) => {
        return showPromise(deleteMutation.run({
            path: { teamId: requireSelectedTeamId(), teamClusterId },
            body: { password }
        }), { ...DELETE_CLUSTER_TOAST_OPTIONS, copy: clusterCopy });
    };

    const updateQueueConcurrency = async (
        teamClusterId: string,
        queueConcurrency: TeamClusterQueueConcurrency,
        queueScopeLimits: TeamClusterQueueScopeLimits
    ) => {
        return showPromise(updateQueueConcurrencyMutation.run({
            path: { teamId: requireSelectedTeamId(), teamClusterId },
            body: { queueConcurrency, queueScopeLimits }
        }), { ...UPDATE_QUEUE_CONCURRENCY_TOAST_OPTIONS, copy: clusterCopy });
    };

    const updateRole = async (
        teamClusterId: string,
        role: TeamClusterRole
    ) => {
        return showPromise(updateRoleMutation.run({
            path: { teamId: requireSelectedTeamId(), teamClusterId },
            body: { role }
        }), { ...UPDATE_CLUSTER_ROLE_TOAST_OPTIONS, copy: clusterCopy });
    };

    const createTransferRequest = async (
        teamClusterId: string,
        destinationClusterId: string
    ) => {
        return showPromise(createTransferRequestMutation.run({
            path: { teamId: requireSelectedTeamId(), teamClusterId },
            body: { destinationClusterId }
        }), { ...CREATE_CLUSTER_TRANSFER_TOAST_OPTIONS, copy: clusterCopy });
    };

    return {
        clusters,
        selectedTeamId,
        selectedClusterId: resolvedSelectedClusterId,
        setSelectedClusterId,
        isLoading: teamClustersQuery.loading && teamClustersQuery.data === null,
        createCluster,
        deleteCluster,
        updateQueueConcurrency,
        updateRole,
        createTransferRequest
    };
};

export default useClusterManagement;
