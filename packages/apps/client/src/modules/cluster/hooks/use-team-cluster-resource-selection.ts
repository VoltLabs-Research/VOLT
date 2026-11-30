import { useClusterResourceLimits, useTeamClusters } from '@/modules/cluster/hooks/team-cluster/queries';
import { useEffect, useMemo } from 'react';
import type { TeamCluster } from '@volt/contracts/modules/cluster/domain';

interface UseTeamClusterResourceSelectionInput {
    teamId: string | null | undefined;
    selectedTeamClusterId: string | null;
    onSelectedTeamClusterIdChange: (teamClusterId: string | null) => void;
    includeResourceLimits?: boolean;
}

const useTeamClusterResourceSelection = ({
    teamId,
    selectedTeamClusterId,
    onSelectedTeamClusterIdChange,
    includeResourceLimits = true
}: UseTeamClusterResourceSelectionInput) => {
    const teamClustersQuery = useTeamClusters(teamId);

    const teamClusters = useMemo<TeamCluster[]>(() => {
        return teamClustersQuery.data?.items ?? [];
    }, [teamClustersQuery.data?.items]);

    useEffect(() => {
        if (!teamId) {
            if (selectedTeamClusterId !== null) {
                onSelectedTeamClusterIdChange(null);
            }
            return;
        }

        if (selectedTeamClusterId && teamClusters.some((cluster) => cluster._id === selectedTeamClusterId)) {
            return;
        }

        onSelectedTeamClusterIdChange(teamClusters[0]?._id ?? null);
    }, [
        onSelectedTeamClusterIdChange,
        selectedTeamClusterId,
        teamClusters,
        teamId
    ]);

    const clusterResourceLimitsQuery = useClusterResourceLimits(teamId, selectedTeamClusterId, includeResourceLimits);

    return {
        teamClusters,
        isLoadingTeamClusters: teamClustersQuery.loading && teamClustersQuery.data === null,
        clusterResourceLimits: includeResourceLimits ? (clusterResourceLimitsQuery.data ?? null) : null,
        isLoadingResourceLimits: includeResourceLimits ? clusterResourceLimitsQuery.loading && clusterResourceLimitsQuery.data === null : false
    };
};

export default useTeamClusterResourceSelection;
