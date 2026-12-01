import type { DeleteTeamClusterResponse } from '@volt/contracts/modules/cluster/domain';

// The server answers what happened and no longer words it.
export const deleteClusterDescription = (result: DeleteTeamClusterResponse): string => {
    if (!result.deleted) {
        return 'Remote uninstall requested. Volt will remove the cluster after the daemon confirms cleanup or the connection times out.';
    }

    return result.manualUninstallRequired
        ? 'Volt removed the cluster from the control plane. Remote uninstall could not be confirmed, so run the manual uninstall command on the host if the stack is still installed.'
        : 'Team cluster deleted from the control plane.';
};
