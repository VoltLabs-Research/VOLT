import { trajectoryCopy } from '@/modules/trajectory/i18n/errors';
import { createPromiseToastOptions } from '@/shared/ui/utils/toast-options';
import { call } from '@pollium/readable-react/http/call';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import useDownload from '@/shared/ui/hooks/use-download';

import type { DownloadTrajectoryAnalysesInput } from '../../api/services/trajectory-service';

const DOWNLOAD_ANALYSES_TOAST = {
    ...createPromiseToastOptions({
        loading: 'Downloading analyses...',
        success: 'Analyses downloaded successfully',
        error: 'Failed to download analyses'
    }),
    copy: trajectoryCopy
};

const readAnalyses = ({ trajectoryId, filename }: DownloadTrajectoryAnalysesInput): Promise<Blob> => call(trajectoryRoutes.downloadAnalyses, {
    path: { trajectoryId },
    query: filename ? { name: filename } : {},
    as: 'blob',
    timeoutMs: 0
});

const buildFilename = ({ filename, trajectoryId }: DownloadTrajectoryAnalysesInput): string => {
    return `${filename || trajectoryId}-analyses.zip`;
};

const useDownloadTrajectoryAnalyses = () => {
    const { download, isDownloading } = useDownload(readAnalyses, {
        toast: DOWNLOAD_ANALYSES_TOAST,
        filename: buildFilename
    });

    return {
        downloadTrajectoryAnalyses: download,
        isDownloading
    };
};

export default useDownloadTrajectoryAnalyses;
