import { authRoutes } from '@volt/contracts/modules/auth/routes';
import { useQuery } from '@pollium/readable-react/query/useQuery';
import { useSession } from '@pollium/readable-react/session/session';
import type { Account } from '@volt/contracts/modules/auth/domain';

/** The signed-in user; null while signed out and until it loads. Changing the account refreshes it. */
export const useCurrentUser = (): Account | null => {
    const signedIn = useSession() !== null;

    return useQuery(authRoutes.getMyAccount, undefined, { staleMs: Infinity, enabled: signedIn }).data;
};
