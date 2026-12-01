import { dailyActivityRoutes } from '@volt/contracts/modules/daily-activity/routes';
import { useQuery } from '@pollium/readable-react/query/useQuery';
import type { DailyActivityScope } from '@volt/contracts/modules/daily-activity/http';

interface UseDailyActivityDataOptions {
    range?: number;
    scope?: DailyActivityScope;
    refreshMs?: number;
};

const DEFAULT_RANGE = 365;

/** The selected team's daily activity; the team comes from the path defaults. */
const useDailyActivityData = ({ range = DEFAULT_RANGE, scope = 'team', refreshMs }: UseDailyActivityDataOptions = {}) => {
    const activity = useQuery(dailyActivityRoutes.getTeamActivitySummary, { query: { range, scope } }, {
        fresh: true,
        staleMs: 0,
        pollMs: refreshMs ?? false
    });

    return { activityData: activity.data ?? [] };
};

export default useDailyActivityData;
