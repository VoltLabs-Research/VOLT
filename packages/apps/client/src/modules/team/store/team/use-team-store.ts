import teamStorage from '@/modules/team/services/team/team-storage';
import { useTeamPresenceStore } from '@/modules/team/store/team/use-team-presence-store';
import { resetTeamScopedStores } from '@/shared/utils/application-store-cleanups';
import { runManualAppCleanup } from '@/shared/utils/app-cleanup-registry';
import { clearData } from '@pollium/readable-react/query/data';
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

    if (pendingSelectedTeamId && teams.some((team) => team._id === pendingSelectedTeamId)) {
        confirmSelectedTeamId(pendingSelectedTeamId);
        return;
    }

    // Before the empty check: the list read before the user's first team was joined is empty, and
    // clearing the pick there sent a new member to set up a cluster their team already had.
    if (pendingSelectedTeamId && selectedTeamId === pendingSelectedTeamId) {
        return;
    }

    if (teams.length === 0) {
        setSelectedTeamId(null);
        return;
    }

    const teamToSelect = teams.find((team) => team._id === selectedTeamId) ?? teams[0];
    if (teamToSelect._id !== selectedTeamId) {
        setSelectedTeamId(teamToSelect._id);
    }
};

const resetTeamDependentStores = (): void => {
    useTeamPresenceStore.getState().reset();
};

// readable-react keeps each answer under its filled path, and every team-scoped route carries
// :teamId, so the next team never reads the last one's; those answers go once nobody reads them.
// What is purged here is the stores'.
export const resetTeamScopedApplicationState = (): void => {
    resetTeamScopedStores();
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

/**
 * Opens a team the user just joined (an invitation, an invite code). What the app read before was
 * answered to someone outside it, a refused cluster list or permissions included, so it is all read
 * again rather than shown, or thrown, as the new member's.
 */
export const enterJoinedTeam = (teamId: string): void => {
    clearData();
    switchSelectedTeam(teamId);
};

export const resetTeamSessionState = (): void => {
    runManualAppCleanup(window.location.pathname, null);
    teamStorage.clearSelectedTeamId();
    useTeamStore.getState().reset();
    resetTeamDependentStores();
};
