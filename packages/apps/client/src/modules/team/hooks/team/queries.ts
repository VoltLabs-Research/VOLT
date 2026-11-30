import { teamRoutes } from '@volt/contracts/modules/team/routes';
import { getData, setData } from '@pollium/readable-react/query/data';
import { fetchQuery, useQuery } from '@pollium/readable-react/query/useQuery';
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

// Read by the route guards outside React.
export const getLoadedTeamPermissions = (teamId: string): string[] | undefined => {
    return getData(teamRoutes.getMyPermissions, { path: { teamId } })?.permissions;
};

export const loadTeamPermissions = async (teamId: string): Promise<string[]> => {
    const answer = await fetchQuery(teamRoutes.getMyPermissions, { path: { teamId } }, { staleMs: TEAM_BOOT_STALE_MS });
    return answer.permissions;
};
