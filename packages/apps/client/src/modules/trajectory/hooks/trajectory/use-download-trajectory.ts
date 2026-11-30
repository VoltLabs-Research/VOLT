import { trajectoryCopy } from '@/modules/trajectory/i18n/errors';
import { createPromiseToastOptions } from '@/shared/ui/utils/toast-options';
import { call } from '@pollium/readable-react/http/call';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import useDownload from '@/shared/ui/hooks/use-download';

import type { DownloadTrajectoryInput } from '../../api/services/trajectory-service';

const EXPORT_TRAJECTORY_TOAST = {
    ...createPromiseToastOptions({
        loading: 'Exporting trajectory...',
        success: 'Trajectory exported successfully',
        error: 'Failed to export trajectory'
    }),
    copy: trajectoryCopy
};

// A whole trajectory may be gigabytes: the read has no time limit.
const readTrajectory = ({ trajectoryId, filename, archive }: DownloadTrajectoryInput): Promise<Blob> => call(trajectoryRoutes.download, {
    path: { trajectoryId },
    query: {
        ...(filename ? { name: filename } : {}),
        ...(archive !== undefined ? { archive } : {})
    },
    as: 'blob',
    timeoutMs: 0
});

const buildFilename = ({ filename, trajectoryId }: DownloadTrajectoryInput, blob: Blob): string => {
    if (blob.type.includes('zip')) return `${filename || trajectoryId}.zip`;
    if (blob.type.includes('gzip')) return `${filename || trajectoryId}.dump.gz`;

    return `${filename || trajectoryId}.dump`;
};

const useDownloadTrajectory = () => {
    const { download, isDownloading } = useDownload(readTrajectory, {
        toast: EXPORT_TRAJECTORY_TOAST,
        filename: buildFilename
    });

    return {
        downloadTrajectory: download,
        isDownloading
    };
};

export default useDownloadTrajectory;
