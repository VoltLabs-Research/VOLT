import { SECRET_KEY_METRICS_POLL_INTERVAL } from '@/modules/team/hooks/secret-key/constants';
import { secretKeyRoutes } from '@volt/contracts/modules/team/routes';
import { useQuery } from '@pollium/readable-react/query/useQuery';

const USAGE_DAYS = 30;

/** One secret key's usage over the last month, polled while on screen; waits for the key's id. */
export default function useSecretKeyUsage(secretKeyId: string | undefined) {
    const query = useQuery(
        secretKeyRoutes.keyUsage,
        secretKeyId ? { path: { secretKeyId }, query: { days: USAGE_DAYS } } : null,
        { pollMs: SECRET_KEY_METRICS_POLL_INTERVAL }
    );

    return {
        usage: query.data ?? undefined,
        isLoading: query.loading && query.data === null,
        error: query.error,
        refetch: query.reload
    };
}
