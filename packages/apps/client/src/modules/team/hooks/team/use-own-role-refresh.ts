import { useCurrentUser } from '@/modules/auth/hooks/use-current-user';
import { SOCKET_TEAM_MEMBER_EVENTS } from '@/modules/socket/events/team';
import useSocketRefresh from '@/shared/ui/hooks/use-socket-refresh';
import { teamRoutes } from '@volt/contracts/modules/team/routes';

const ROLE_EVENTS = [SOCKET_TEAM_MEMBER_EVENTS.UPDATED];
const ROLE_RESOURCES = [teamRoutes.getMyRole];

/** A member whose role changed reads it again, so what every page lets them do follows at once. */
const useOwnRoleRefresh = (): void => {
    const userId = useCurrentUser()?._id;

    useSocketRefresh(ROLE_EVENTS, ROLE_RESOURCES, {
        enabled: userId !== undefined,
        matches: (payload) => (payload as { userId?: unknown } | null)?.userId === userId
    });
};

export default useOwnRoleRefresh;
