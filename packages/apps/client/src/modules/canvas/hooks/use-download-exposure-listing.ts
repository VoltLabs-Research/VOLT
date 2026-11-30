import { pluginCopy } from '@/modules/plugin/i18n/errors';
import { createCrudToastOptions } from '@/shared/ui/utils/toast-options';
import useDownload from '@/shared/ui/hooks/use-download';
import { call } from '@pollium/readable-react/http/call';
import { pluginRoutes } from '@volt/contracts/modules/plugin/routes';

export type ListingExportFormat = 'json' | 'csv';

export const DEFAULT_LISTING_EXPORT_FORMAT: ListingExportFormat = 'json';

export interface DownloadExposureListingParams {
    pluginId: string;
    exposureId?: string;
    trajectoryId?: string;
    analysisId?: string;
    exposureName?: string;
    format?: ListingExportFormat;
}

const DOWNLOAD_LISTING_TOAST = {
    ...createCrudToastOptions({
        action: 'Downloading',
        subject: 'listing',
        success: 'Listing downloaded successfully'
    }),
    copy: pluginCopy
};

const buildFilename = ({ pluginId, exposureId, analysisId, format }: DownloadExposureListingParams): string => {
    const extension = format ?? DEFAULT_LISTING_EXPORT_FORMAT;

    return `${pluginId}_${exposureId ?? 'all'}_${analysisId ?? 'all'}_listing.${extension}`;
};

const readListing = ({ pluginId, format, ...filters }: DownloadExposureListingParams): Promise<Blob> => (
    call(pluginRoutes.exportPluginListingDocuments, {
        path: { pluginId },
        query: { ...filters, format: format ?? DEFAULT_LISTING_EXPORT_FORMAT },
        as: 'blob',
        timeoutMs: 0
    })
);

const useDownloadExposureListing = () => {
    return useDownload(readListing, {
        toast: DOWNLOAD_LISTING_TOAST,
        filename: buildFilename
    });
};

export default useDownloadExposureListing;
