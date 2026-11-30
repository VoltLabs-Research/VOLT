import useAllPages from '@/shared/ui/hooks/use-all-pages';
import { teamRoleRoutes } from '@volt/contracts/modules/team/routes';

/** Every role of a team; waits while there is no team. */
export default function useTeamRoleData({ teamId }: { teamId?: string | null } = {}) {
    const roles = useAllPages(teamRoleRoutes.list, teamId ? { path: { teamId } } : null);
    return { roles: roles.items };
}
