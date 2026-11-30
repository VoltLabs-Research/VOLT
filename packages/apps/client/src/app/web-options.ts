import { getBackendOrigin } from '@/app/core/http/utils/backend-origin';
import { getClientTraceId } from '@/app/core/http/utils/trace';
import { useTeamStore } from '@/modules/team/store/team/use-team-store';
import { appCopy } from '@/shared/errors/copy';
import type { WebOptions } from '@pollium/readable-react/app/config';

/** How readable-react talks to VOLT's server: what `mount` configures before the app draws. */
export const webOptions: WebOptions = {
    name: 'volt',
    // Read on every call, since /connect and the local stack change it. The contracts' paths carry
    // /api, so this is the server's origin, the page's own while none is configured.
    apiUrl: getBackendOrigin,
    // Where VOLT kept the token before; moved once, so nobody is signed out by the move.
    legacyKeys: ['authToken'],
    // A blob call gives `timeoutMs: 0`, as a large download takes longer.
    timeoutMs: 30_000,
    credentials: 'include',
    onRequest: (init) => {
        init.headers['x-trace-id'] = getClientTraceId();
    },
    // The team-scoped routes (`/api/.../:teamId/...`) work on the selected team unless told otherwise.
    pathDefaults: () => ({ teamId: useTeamStore.getState().selectedTeamId ?? undefined }),
    copy: appCopy
};
