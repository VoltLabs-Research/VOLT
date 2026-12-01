import { clearSocketSession } from '@/modules/socket/services/socket-auth-session';
import { resetTeamSessionState } from '@/modules/team/store/team/use-team-store';
import { session } from '@pollium/readable-react/session/session';

/**
 * What follows the session besides readable-react's own data and its channel, which reconnects with
 * each new token by itself: the end of a session (signing out, a token the server refused, another
 * tab) lets go of the channel and leaves the team, its stores and the old query client's data behind.
 */
export const followSession = (): void => {
    session.onEnd(() => {
        clearSocketSession();
        resetTeamSessionState();
    });
};
