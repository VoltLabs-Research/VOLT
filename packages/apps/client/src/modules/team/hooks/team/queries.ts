import { teamRoutes } from '@volt/contracts/modules/team/routes';
import { call } from '@pollium/readable-react/http/call';
import { getData, setData } from '@pollium/readable-react/query/data';
import { invalidate } from '@pollium/readable-react/query/useMutation';
import { fetchQuery, useQuery } from '@pollium/readable-react/query/useQuery';
import { useMutation as useLegacyMutation } from '@tanstack/react-query';
import type { CreateTeamInput } from '@volt/contracts/modules/team/http';
import type { Team } from '@volt/contracts/modules/team/domain';

// The teams and their permissions change rarely and are read on every page, so they stay fresh a while.
const TEAM_BOOT_STALE_MS = 5 * 60 * 1000;

/** The signed-in user's teams. */
export const useTeams = (enabled = true) => {
    return useQuery(teamRoutes.listUserTeams, {}, { enabled, staleMs: TEAM_BOOT_STALE_MS });
};

// Read by the route guards outside React.
export const getLoadedTeams = (): Team[] | undefined => getData(teamRoutes.listUserTeams);

export const loadTeams = (): Promise<Team[]> => {
    return fetchQuery(teamRoutes.listUserTeams, {}, { staleMs: TEAM_BOOT_STALE_MS });
};

/** Puts a team the api just answered into the teams list, at the top when it is new. */
export const upsertLoadedTeam = (team: Team): void => {
    setData(teamRoutes.listUserTeams, {}, (teams) => {
        if (!teams) return undefined;
        return teams.some((each) => each._id === team._id)
            ? teams.map((each) => each._id === team._id ? team : each)
            : [team, ...teams];
    });
};

/** What the signed-in user may do in a team; waits while there is none. */
export const useTeamPermissionsQuery = (teamId: string | null | undefined) => {
    return useQuery(teamRoutes.getMyPermissions, teamId ? { path: { teamId } } : null, {
        staleMs: TEAM_BOOT_STALE_MS,
        select: (answer) => answer.permissions
    });
};

// PostAuthOnboarding is being edited by the user and still calls this with react-query's
// mutateAsync; it moves to useMutation(teamRoutes.create) with that edit.
export const useCreateTeamMutation = () => useLegacyMutation<Team, Error, CreateTeamInput>({
    mutationFn: (body) => call(teamRoutes.create, { body }),
    onSuccess: (team) => {
        upsertLoadedTeam(team);
        void invalidate(teamRoutes.listUserTeams);
    }
});
