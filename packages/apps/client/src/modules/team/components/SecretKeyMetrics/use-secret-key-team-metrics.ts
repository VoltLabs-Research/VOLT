import { SECRET_KEY_METRICS_POLL_INTERVAL } from '@/modules/team/hooks/secret-key/constants';
import { secretKeyRoutes } from '@volt/contracts/modules/team/routes';
import { useQuery } from '@pollium/readable-react/query/useQuery';

const METRICS_DAYS = 30;

/** The selected team's secret key usage over the last month, polled while on screen. */
export default function useSecretKeyTeamMetrics() {
    const query = useQuery(secretKeyRoutes.teamMetrics, { query: { days: METRICS_DAYS } }, {
        pollMs: SECRET_KEY_METRICS_POLL_INTERVAL
    });

    return {
        metrics: query.data ?? undefined,
        isLoading: query.loading && query.data === null,
        error: query.error,
        refetch: query.reload
    };
}
