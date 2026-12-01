import { pluginCopy } from '@/modules/plugin/i18n/errors';
import { createCrudToastOptions } from '@/shared/ui/utils/toast-options';
import useDownload from '@/shared/ui/hooks/use-download';
import { call } from '@pollium/readable-react/http/call';
import { pluginRoutes } from '@volt/contracts/modules/plugin/routes';

interface DownloadAnalysisListingsParams {
    analysisId: string;
}

const DOWNLOAD_ANALYSIS_LISTINGS_TOAST = {
    ...createCrudToastOptions({
        action: 'Downloading',
        subject: 'analysis listings',
        success: 'Analysis listings downloaded successfully'
    }),
    copy: pluginCopy
};

const buildFilename = ({ analysisId }: DownloadAnalysisListingsParams, blob: Blob): string => {
    const extension = blob.type.includes('zip') ? 'zip' : 'csv';

    return `AnalysisID-${analysisId}.${extension}`;
};

// A large analysis takes a while to pack, so the call has no time limit.
const readListings = ({ analysisId }: DownloadAnalysisListingsParams): Promise<Blob> => (
    call(pluginRoutes.exportListingRowsByAnalysisId, { path: { analysisId }, as: 'blob', timeoutMs: 0 })
);

const useDownloadAnalysisListings = () => {
    return useDownload(readListings, {
        toast: DOWNLOAD_ANALYSIS_LISTINGS_TOAST,
        filename: buildFilename
    });
};

export default useDownloadAnalysisListings;
