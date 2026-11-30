import { pluginCopy } from '@/modules/plugin/i18n/errors';
import { showPromise } from '@/shared/ui/hooks/toast';
import { createPromiseToastOptions } from '@/shared/ui/utils/toast-options';
import { triggerBrowserDownload } from '@/shared/utils/file';
import { pluginRoutes } from '@volt/contracts/modules/plugin/routes';
import { call } from '@pollium/readable-react/http/call';
import { useCallback } from 'react';

const EXPORT_PLUGIN_TOAST = createPromiseToastOptions({
    loading: 'Exporting plugin...',
    success: 'Plugin exported successfully',
    error: 'Failed to export plugin'
});

interface ExportPluginInput {
    pluginId: string;
    filename: string;
}

/** Downloads a plugin's archive; it can be large, so the call has no time limit. */
const useExportPlugin = () => useCallback(async ({ pluginId, filename }: ExportPluginInput): Promise<void> => {
    const exporting = call(pluginRoutes.exportPlugin, { path: { pluginId }, as: 'blob', timeoutMs: 0 })
        .then((blob) => triggerBrowserDownload(blob, filename));

    await showPromise(exporting, { ...EXPORT_PLUGIN_TOAST, copy: pluginCopy }).catch(() => undefined);
}, []);

export default useExportPlugin;
