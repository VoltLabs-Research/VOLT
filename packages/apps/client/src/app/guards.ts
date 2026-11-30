import {
    getClusterOnboardingRedirectPath,
    getOnboardingRedirectPath
} from '@/modules/auth/services/post-auth-destination-storage';
import { getLoadedTeamClusters, loadTeamClusters } from '@/modules/cluster/hooks/team-cluster/queries';
import { hasUsableTeamCluster } from '@/modules/cluster/utils/is-team-cluster-usable';
import { localStackMode } from '@/modules/local-stack/services/local-stack-mode';
import { getLoadedTeamPermissions, getLoadedTeams, loadTeamPermissions, loadTeams } from '@/modules/team/hooks/team/queries';
import { canAccessByPermissions } from '@/modules/team/utils/team/permission-evaluator';
import { selectTeamFrom, useTeamStore } from '@/modules/team/store/team/use-team-store';
import type { Guard, TierGuards, Verdict } from '@pollium/readable-react/pages/guards';

// A guard that answers a promise draws the pending state in place of the whole tier, layouts
// included, so each one answers at once from what is loaded and asks only when nothing is.

// Onboarding and invitations are how a user comes to have a team, so they open without one.
const opensWithoutTeam = (path: string): boolean => (
    path === '/onboarding' || path.startsWith('/onboarding/') || path.startsWith('/team-invitation/')
);

// A backend running in this tab has no machine to offer the page.
const machineGuard: Guard = ({ meta }) => (
    meta?.requiresMachine && localStackMode.isEnabled() ? '/dashboard' : null
);

const CLUSTER_LIST_PERMISSION = 'team:read';

const hasSelectedTeam = (): boolean => useTeamStore.getState().selectedTeamId !== null;

// No team sends the user to make or join one, and back where they were going afterwards.
const teamGuard: Guard = ({ path, search }) => {
    if (opensWithoutTeam(path)) return null;

    const toOnboarding = getOnboardingRedirectPath(`${path}${search}`);
    const teams = getLoadedTeams();

    if (teams !== undefined && (teams.length === 0 || hasSelectedTeam())) {
        return teams.length === 0 ? toOnboarding : null;
    }

    // The selection is written here, after the render the guard runs in.
    const selecting = teams === undefined ? loadTeams() : Promise.resolve(teams);
    return selecting.then((loaded): Verdict => {
        useTeamStore.getState().hydrateSelectedTeamId();
        selectTeamFrom(loaded);
        return hasSelectedTeam() ? null : toOnboarding;
    });
};

// A team with no connected cluster has nowhere to run anything: its cluster setup comes first. The
// clusters are read with team:read, so a role without it is not asked: the refusal would fail the guard
// on every page, and a guard that answers a promise each time is run again and again.
const clusterGuard: Guard = ({ path, search }) => {
    const teamId = useTeamStore.getState().selectedTeamId;
    if (opensWithoutTeam(path) || teamId === null) return null;

    const verdict = (clusters: { items: Parameters<typeof hasUsableTeamCluster>[0] }): Verdict => (
        hasUsableTeamCluster(clusters.items) ? null : getClusterOnboardingRedirectPath(`${path}${search}`)
    );
    const decide = (permissions: string[]): Verdict | Promise<Verdict> => {
        if (!canAccessByPermissions(permissions, [CLUSTER_LIST_PERMISSION])) return null;

        const loaded = getLoadedTeamClusters(teamId);
        return loaded === undefined ? loadTeamClusters(teamId).then(verdict) : verdict(loaded);
    };
    const permissions = getLoadedTeamPermissions(teamId);

    return permissions === undefined ? loadTeamPermissions(teamId).then(decide) : decide(permissions);
};

/**
 * The checks after readable-react's own (signed in for a protected page, signed out for a guest
 * one), in order. What a page needs in permissions is not a redirect: PageAccess shows it in place.
 */
export const guards: TierGuards = {
    protected: [machineGuard, teamGuard, clusterGuard]
};
