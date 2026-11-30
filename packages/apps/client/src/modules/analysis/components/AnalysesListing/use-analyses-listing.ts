import { analysisCopy } from '@/modules/analysis/i18n/errors';
import { removeAnalysisCaches } from '@/modules/analysis/services/cache';
import { SOCKET_ANALYSIS_EVENTS } from '@/modules/socket/events/analysis';
import { SOCKET_TEAM_EVENTS } from '@/modules/socket/events/team';
import useSocketEvent from '@/modules/socket/hooks/use-socket-event';
import useListingPages from '@/shared/ui/components/DocumentListing/use-listing-pages';
import { invalidate, useMutation } from '@pollium/readable-react/query/useMutation';
import { analysisRoutes } from '@volt/contracts/modules/analysis/routes';
import { useCallback } from 'react';

const refreshAnalyses = () => {
    void invalidate(analysisRoutes.listByTeamId);
};

/**
 * The team's analyses for the analyses listing, on readable-react. An analysis created, finished,
 * failed or deleted elsewhere refreshes the rows through the socket events until the gateways wave;
 * a delete here also leaves the canvas's analysis caches, which are still react-query's.
 */
const useAnalysesListing = () => {
    const rows = useListingPages(analysisRoutes.listByTeamId, {}, {
        failedTitle: 'Failed to load analyses',
        copy: analysisCopy
    });
    const { run } = useMutation(analysisRoutes.remove);

    useSocketEvent(SOCKET_ANALYSIS_EVENTS.CREATED, refreshAnalyses);
    useSocketEvent(SOCKET_ANALYSIS_EVENTS.STATUS_CHANGED, refreshAnalyses);
    useSocketEvent(SOCKET_ANALYSIS_EVENTS.DELETED, refreshAnalyses);
    useSocketEvent(SOCKET_TEAM_EVENTS.JOB_UPDATED, refreshAnalyses);

    const deleteAnalysis = useCallback(async (analysisId: string): Promise<void> => {
        await run({ path: { analysisId } });
        removeAnalysisCaches(analysisId);
    }, [run]);

    return { rows, deleteAnalysis };
};

export default useAnalysesListing;
