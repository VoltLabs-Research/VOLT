import { useCallback } from 'react';
import { analysisCopy } from '@/modules/analysis/i18n/errors';
import { removeAnalysisCaches } from '@/modules/analysis/services/cache';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { analysisRoutes } from '@volt/contracts/modules/analysis/routes';
import { pluginRoutes } from '@volt/contracts/modules/plugin/routes';
import { confirm } from '@/shared/ui/hooks/use-confirm';
import { showPromise } from '@/shared/ui/hooks/toast';
import { createCrudToastOptions } from '@/shared/ui/utils/toast-options';
import { sileo } from 'sileo';
import type { ListingRowData } from '@volt/contracts/modules/plugin/listing';
import { createListingDeleteConfirmation } from '@/shared/ui/utils/listing-messages';

const deleteAnalysisMessage = createListingDeleteConfirmation<ListingRowData>({
    singularName: 'analysis',
    pluralName: 'analyses',
    untitledLabel: 'Untitled Analysis',
    getTitle: (row) => row.trajectoryName ?? undefined
});

const useDeletePluginListingAnalyses = () => {
    // A listing row is an analysis's output, read from the plugin's listing routes.
    const { run } = useMutation(analysisRoutes.remove, {
        invalidates: [pluginRoutes.getPluginListingDocuments, pluginRoutes.getListingRowsByAnalysisId]
    });

    return useCallback(async (rows: ListingRowData[]) => {
        const analysisIds = rows
            .map((row) => row.analysisId)
            .filter((analysisId): analysisId is string => Boolean(analysisId));

        if (!analysisIds.length) {
            sileo.error({ title: 'No analysis ID found for deletion' });
            return;
        }

        const matchingRows = rows.filter((row) => analysisIds.includes(String(row.analysisId)));
        const isConfirmed = await confirm(deleteAnalysisMessage(matchingRows));
        if (!isConfirmed) return;

        await Promise.all(analysisIds.map((analysisId) =>
            showPromise(run({ path: { analysisId } }).then(() => {
                removeAnalysisCaches(analysisId);
            }), {
                ...createCrudToastOptions({ action: 'Deleting', subject: 'Analysis' }),
                copy: analysisCopy
            })
        )).catch(() => undefined);
    }, [run]);
};

export default useDeletePluginListingAnalyses;