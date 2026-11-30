import useAllPages from '@/shared/ui/hooks/use-all-pages';
import { teamMemberRoutes } from '@volt/contracts/modules/team/routes';

/** Every member of a team; waits while there is no team. */
export default function useTeamMemberData({ teamId }: { teamId?: string | null } = {}) {
    const members = useAllPages(teamMemberRoutes.list, teamId ? { path: { teamId } } : null);
    return { members: members.items };
}
