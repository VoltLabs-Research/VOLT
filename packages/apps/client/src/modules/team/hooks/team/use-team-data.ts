import { useTeams } from '@/modules/team/hooks/team/queries';
import { selectTeamFrom, useTeamStore } from '@/modules/team/store/team/use-team-store';
import { useEffect } from 'react';

interface UseTeamDataOptions {
    enabled?: boolean;
}

export default function useTeamData(options?: UseTeamDataOptions) {
    const enabled = options?.enabled ?? true;
    const pendingSelectedTeamId = useTeamStore((state) => state.pendingSelectedTeamId);
    const selectedTeamId = useTeamStore((state) => state.selectedTeamId);
    const hasHydratedSelection = useTeamStore((state) => state.hasHydratedSelection);
    const hydrateSelectedTeamId = useTeamStore((state) => state.hydrateSelectedTeamId);

    const teamsQuery = useTeams(enabled);

    const teams = teamsQuery.data ?? [];
    const isTeamsLoading = teamsQuery.loading && teamsQuery.data === null;

    useEffect(() => {
        if (!enabled) {
            return;
        }

        hydrateSelectedTeamId();
    }, [enabled, hydrateSelectedTeamId]);

    useEffect(() => {
        if (!enabled || !hasHydratedSelection || !teamsQuery.data) return;

        selectTeamFrom(teamsQuery.data);
    }, [enabled, hasHydratedSelection, pendingSelectedTeamId, teamsQuery.data, selectedTeamId]);

    return {
        teams,
        isTeamsLoading,
        selectedTeamId
    };
}
