import { useCallback, useMemo } from 'react';
import { usePluginListingPages } from '@/modules/plugin/hooks/listing/queries';
import { useListingRows } from '@/shared/ui/components/DocumentListing/use-listing-pages';
import { pluginCopy } from '@/modules/plugin/i18n/errors';
import useDeletePluginListingAnalyses from '@/modules/plugin/hooks/listing/use-delete-plugin-listing-analyses';
import usePluginSelectors from '@/modules/plugin/hooks/plugin/use-plugin-selectors';
import { normalizeListingColumns } from '@/modules/plugin/utils/listing/normalize-listing-columns';
import { buildListingRowMenuOptions } from '@/modules/plugin/utils/listing/listing-row-menu-options';
import { useNavigate } from 'react-router-dom';
import type { MenuOption } from '@/shared/contracts/menu';
import type { ListingRowData } from '@volt/contracts/modules/plugin/listing';

const PAGE_SIZE = 20;

interface PluginListingContext {
    pluginId: string;
    exposureName?: string;
    exposureId?: string;
    trajectoryId?: string;
    analysisId?: string;
    teamId?: string;
}

interface UsePluginListingParams extends PluginListingContext {
    showTrajectoryColumn?: boolean;
}

const usePluginListing = ({
    pluginId,
    exposureName,
    exposureId,
    trajectoryId,
    analysisId,
    teamId,
    showTrajectoryColumn
}: UsePluginListingParams) => {
    const navigate = useNavigate();
    const deleteRows = useDeletePluginListingAnalyses();
    const { pluginsById } = usePluginSelectors();

    const isEnabled = !!(pluginId && (exposureName || exposureId) && (trajectoryId || teamId));

    const pages = usePluginListingPages(
        { pluginId, exposureName, exposureId, trajectoryId, analysisId },
        { limit: PAGE_SIZE, enabled: isEnabled }
    );
    const rows = useListingRows(pages, pages.items, 'Failed to load listing.', pluginCopy);
    const listingMeta = pages.meta;

    const columns = useMemo(
        () => normalizeListingColumns(listingMeta?.columns, showTrajectoryColumn ?? !trajectoryId),
        [listingMeta?.columns, showTrajectoryColumn, trajectoryId]
    );

    const getMenuOptions = useCallback((item: ListingRowData, selectedItems: ListingRowData[]): MenuOption[] => {
        const targetRows = selectedItems.includes(item) ? selectedItems : [item];

        return buildListingRowMenuOptions({
            row: item,
            subListingNames: listingMeta?.subListingNames ?? [],
            navigate,
            allowRowNavigation: targetRows.length === 1,
            onDelete: () => deleteRows(targetRows)
        });
    }, [deleteRows, navigate, listingMeta?.subListingNames]);

    return {
        columns,
        rows,
        // Rows stored without a name fall back to the plugin's own name for the exposure, never its id.
        resolvedExposureName: listingMeta?.exposureName
            || exposureName
            || pluginsById[pluginId]?.exposures?.find((exposure) => exposure._id === exposureId)?.name,
        getMenuOptions
    };
};

export default usePluginListing;
