import { authRoutes } from '@volt/contracts/modules/auth/routes';
import { systemRoutes } from '@volt/contracts/modules/system/routes';
import { call } from '@pollium/readable-react/http/call';
import { fetchQuery } from '@pollium/readable-react/query/useQuery';
import { session } from '@pollium/readable-react/session/session';

const loadCurrentUser = (): Promise<unknown> => {
    return fetchQuery(authRoutes.getMyAccount, undefined, { staleMs: Infinity });
};

// A server in local mode has a single user, who signs in without credentials.
const signInLocally = async (): Promise<void> => {
    const { mode } = await fetchQuery(systemRoutes.config, undefined, { staleMs: Infinity });
    if (mode !== 'local') return;

    const { token } = await call(authRoutes.localSignIn);
    session.start(token);
    await loadCurrentUser();
};

/**
 * Runs before the app first draws. A stored token is checked by loading its user: the server
 * refusing it ends the session, while a failure to reach the server keeps it, so the pages show
 * their own errors instead of a sign-in. With no session left a local server signs its user in.
 */
export const restoreSession = async (): Promise<void> => {
    if (session.token !== null) {
        await loadCurrentUser().catch(() => undefined);
    }

    if (session.token === null) {
        await signInLocally().catch(() => undefined);
    }
};
