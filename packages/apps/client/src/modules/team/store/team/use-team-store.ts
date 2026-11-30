import { TEAM_INVITATION_QUERY_KEYS } from '@/modules/team/hooks/invitation/queries';
import { TEAM_MEMBER_QUERY_KEYS } from '@/modules/team/hooks/member/queries';
import { TEAM_QUERY_KEYS } from '@/modules/team/hooks/team/queries';
import { TEAM_ROLE_QUERY_KEYS } from '@/modules/team/hooks/role/queries';
import teamStorage from '@/modules/team/services/team/team-storage';
import { useTeamPresenceStore } from '@/modules/team/store/team/use-team-presence-store';
import { resetTeamScopedStores } from '@/shared/utils/application-store-cleanups';
import queryClient from '@/shared/query/query-client';
import { getPreservedQueryPrefixes, runManualAppCleanup } from '@/shared/utils/app-cleanup-registry';
import { create } from 'zustand';
import type { Team } from '@volt/contracts/modules/team/domain';

interface TeamStore {
    selectedTeamId: string | null;
    pendingSelectedTeamId: string | null;
    hasHydratedSelection: boolean;
    hydrateSelectedTeamId: () => void;
    confirmSelectedTeamId: (teamId: string) => void;
    setSelectedTeamId: (teamId: string | null) => void;
    reset: () => void;
}

const initialState = {
    selectedTeamId: null,
    pendingSelectedTeamId: null,
    hasHydratedSelection: false
};

export const useTeamStore = create<TeamStore>((set) => ({
    ...initialState,

    hydrateSelectedTeamId: () => {
        const storedTeamId = teamStorage.getSelectedTeamId();

        set((state) => {
            if (state.hasHydratedSelection) {
                return state;
            }

            return {
                selectedTeamId: storedTeamId,
                pendingSelectedTeamId: null,
                hasHydratedSelection: true
            };
        });
    },

    confirmSelectedTeamId: (teamId) => {
        set((state) => {
            if (state.selectedTeamId !== teamId || state.pendingSelectedTeamId !== teamId) {
                return state;
            }

            return {
                pendingSelectedTeamId: null
            };
        });
    },

    setSelectedTeamId: (teamId) => {
        if (teamId) {
            teamStorage.setSelectedTeamId(teamId);
        } else {
            teamStorage.clearSelectedTeamId();
        }

        set({
            selectedTeamId: teamId,
            pendingSelectedTeamId: teamId,
            hasHydratedSelection: true
        });
    },

    reset: () => set(initialState)
}));

/**
 * Keeps the selection on a team the user has: a team picked but not in the list yet (created or joined
 * a moment ago) stays picked, a stored team that is gone gives way to the first one, and no teams
 * clear it.
 */
export const selectTeamFrom = (teams: Team[]): void => {
    const { selectedTeamId, pendingSelectedTeamId, setSelectedTeamId, confirmSelectedTeamId } = useTeamStore.getState();

    if (teams.length === 0) {
        setSelectedTeamId(null);
        return;
    }

    if (pendingSelectedTeamId && teams.some((team) => team._id === pendingSelectedTeamId)) {
        confirmSelectedTeamId(pendingSelectedTeamId);
        return;
    }

    if (pendingSelectedTeamId && selectedTeamId === pendingSelectedTeamId) {
        return;
    }

    const teamToSelect = teams.find((team) => team._id === selectedTeamId) ?? teams[0];
    if (teamToSelect._id !== selectedTeamId) {
        setSelectedTeamId(teamToSelect._id);
    }
};

const resetTeamDependentStores = (): void => {
    queryClient.removeQueries({ queryKey: TEAM_QUERY_KEYS.permissions() });
    queryClient.removeQueries({ queryKey: TEAM_MEMBER_QUERY_KEYS.members() });
    queryClient.removeQueries({ queryKey: TEAM_ROLE_QUERY_KEYS.roles() });
    queryClient.removeQueries({ queryKey: TEAM_INVITATION_QUERY_KEYS.invitations() });
    useTeamPresenceStore.getState().reset();
};

const isPreservedQuery = (queryKey: readonly unknown[]): boolean => {
    const first = queryKey[0];
    if (typeof first !== 'string') return false;
    return getPreservedQueryPrefixes().includes(first);
};

// readable-react keeps each answer under its filled path, and every team-scoped route carries
// :teamId, so the next team never reads the last one's; those answers go once nobody reads them.
// What is purged here is the old query client's and the stores'.
export const resetTeamScopedApplicationState = (): void => {
    resetTeamScopedStores();

    queryClient.removeQueries({
        predicate: (query) => !isPreservedQuery(query.queryKey)
    });

    resetTeamDependentStores();
};

export const switchSelectedTeam = (teamId: string | null): void => {
    const teamState = useTeamStore.getState();

    if (teamState.selectedTeamId === teamId) {
        return;
    }

    if (teamState.selectedTeamId) {
        resetTeamScopedApplicationState();
    }

    teamState.setSelectedTeamId(teamId);
};

export const resetTeamSessionState = (): void => {
    runManualAppCleanup(window.location.pathname, null);
    teamStorage.clearSelectedTeamId();
    useTeamStore.getState().reset();
    resetTeamDependentStores();
};
