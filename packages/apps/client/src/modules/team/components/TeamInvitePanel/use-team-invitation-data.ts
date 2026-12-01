import { useSelectedTeamId } from '@/modules/team/hooks/team/use-selected-team';
import useAllPages from '@/shared/ui/hooks/use-all-pages';
import { TeamInvitationStatus } from '@volt/contracts/modules/team/domain';
import { teamInvitationRoutes } from '@volt/contracts/modules/team/routes';

/** The selected team's pending invitations, every page of them. */
export default function useTeamInvitationData() {
    const teamId = useSelectedTeamId();
    const pending = useAllPages(teamInvitationRoutes.list, teamId ? { path: { teamId }, query: { status: TeamInvitationStatus.Pending } } : null);

    return {
        invitations: pending.items,
        isLoading: pending.loading && pending.data === null,
        teamId
    };
}
