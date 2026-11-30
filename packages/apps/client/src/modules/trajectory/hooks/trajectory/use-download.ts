import { showPromise } from '@/shared/ui/hooks/toast';
import { triggerBrowserDownload } from '@/shared/utils/file';
import { useCallback, useState } from 'react';
import type { PromiseToastOptions } from '@/shared/ui/utils/toast-options';

interface DownloadOptions<TParams> {
    toast: PromiseToastOptions;
    filename: (params: TParams, blob: Blob) => string;
}

// Reads a file with `read` and hands it to the browser, toasting how it went. The shared
// use-blob-download takes a react-query mutation; this takes the read itself.
const useDownload = <TParams,>(
    read: (params: TParams) => Promise<Blob>,
    { toast, filename }: DownloadOptions<TParams>
) => {
    const [active, setActive] = useState(0);

    const download = useCallback(async (params: TParams): Promise<void> => {
        setActive((count) => count + 1);
        try {
            await showPromise((async () => {
                const blob = await read(params);
                triggerBrowserDownload(blob, filename(params, blob));
                return blob;
            })(), toast);
        } catch {
            // The toast already said it failed.
        } finally {
            setActive((count) => count - 1);
        }
    }, [filename, read, toast]);

    return { download, isDownloading: active > 0 };
};

export default useDownload;
