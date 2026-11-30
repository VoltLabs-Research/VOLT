import { clearSocketSession, updateSocketAuthToken } from '@/modules/socket/services/socket-auth-session';
import { resetTeamSessionState } from '@/modules/team/store/team/use-team-store';
import { session } from '@pollium/readable-react/session/session';

/**
 * What follows the session besides readable-react's own data: the socket.io channel signs in with
 * each new token, and the end of a session (signing out, a token the server refused, another tab)
 * leaves the team, its stores and the old query client's data behind.
 */
export const followSession = (): void => {
    let previous: string | null | undefined;

    session.subscribe(() => {
        const token = session.token;
        if (token === previous) return;

        previous = token;
        updateSocketAuthToken(token);
    });

    session.onEnd(() => {
        clearSocketSession();
        resetTeamSessionState();
    });
};
