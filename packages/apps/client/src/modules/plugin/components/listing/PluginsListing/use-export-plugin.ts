import { pluginCopy } from '@/modules/plugin/i18n/errors';
import useDownload from '@/shared/ui/hooks/use-download';
import { createPromiseToastOptions } from '@/shared/ui/utils/toast-options';
import { pluginRoutes } from '@volt/contracts/modules/plugin/routes';
import { call } from '@pollium/readable-react/http/call';

const EXPORT_PLUGIN_TOAST = {
    ...createPromiseToastOptions({
        loading: 'Exporting plugin...',
        success: 'Plugin exported successfully',
        error: 'Failed to export plugin'
    }),
    copy: pluginCopy
};

interface ExportPluginInput {
    pluginId: string;
    filename: string;
}

// An archive can be large, so the read has no time limit.
const readPluginArchive = ({ pluginId }: ExportPluginInput): Promise<Blob> => (
    call(pluginRoutes.exportPlugin, { path: { pluginId }, as: 'blob', timeoutMs: 0 })
);

const pluginFilename = ({ filename }: ExportPluginInput): string => filename;

/** Downloads a plugin's archive. */
const useExportPlugin = () => useDownload(readPluginArchive, { toast: EXPORT_PLUGIN_TOAST, filename: pluginFilename }).download;

export default useExportPlugin;
