import { trajectoryCopy } from '@/modules/trajectory/i18n/errors';
import { call } from '@pollium/readable-react/http/call';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import { showPromise } from '@/shared/ui/hooks/toast';
import type { PromiseToastOptions } from '@/shared/ui/utils/toast-options';
import { triggerBrowserDownload } from '@/shared/utils/file';
import { useCallback, useState } from 'react';

interface UseDownloadSamplesReturn {
    downloadAllSamples: () => Promise<void>;
    isDownloading: boolean;
}

const DOWNLOAD_SAMPLES_TOAST: PromiseToastOptions = {
    loading: { title: 'Downloading samples...' },
    success: { title: 'Samples downloaded' },
    error: { title: 'Failed to download samples' },
    copy: trajectoryCopy
};

export default function useDownloadSamples(): UseDownloadSamplesReturn {
    const [isDownloading, setIsDownloading] = useState(false);

    const downloadAllSamples = useCallback(async () => {
        setIsDownloading(true);
        try {
            await showPromise(
                async () => {
                    const files = await call(trajectoryRoutes.listSamples);

                    for (const filename of files) {
                        const blob = await call(trajectoryRoutes.downloadSamples, {
                            path: { filename },
                            as: 'blob',
                            timeoutMs: 0
                        });
                        triggerBrowserDownload(blob, filename);
                    }
                },
                DOWNLOAD_SAMPLES_TOAST
            );
        } finally {
            setIsDownloading(false);
        }
    }, []);

    return {
        downloadAllSamples,
        isDownloading
    };
}
