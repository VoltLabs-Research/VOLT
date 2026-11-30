import { useTeamsQuery } from '@/modules/team/hooks/team/queries';
import { selectTeamFrom, useTeamStore } from '@/modules/team/store/team/use-team-store';
import useAccessDenied from '@/shared/ui/hooks/use-access-denied';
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

    const { checkAccessDeniedError } = useAccessDenied();

    const teamsQuery = useTeamsQuery(undefined, { enabled });

    const teams = teamsQuery.data ?? [];
    const isTeamsLoading = teamsQuery.isLoading;

    useEffect(() => {
        if (!enabled) {
            return;
        }

        hydrateSelectedTeamId();
    }, [enabled, hydrateSelectedTeamId]);

    useEffect(() => {
        if (teamsQuery.error) {
            checkAccessDeniedError(teamsQuery.error);
        }
    }, [teamsQuery.error, checkAccessDeniedError]);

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
