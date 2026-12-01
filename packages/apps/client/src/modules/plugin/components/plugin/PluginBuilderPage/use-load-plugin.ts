import { usePluginBuilderStore } from '@/modules/plugin/store/plugin/use-plugin-builder-store';
import { pluginCopy } from '@/modules/plugin/i18n/errors';
import { isAccessDeniedError, resolveErrorTitle } from '@/shared/errors/core/report-error';
import { pluginRoutes } from '@volt/contracts/modules/plugin/routes';
import { useQuery } from '@pollium/readable-react/query/useQuery';
import { useEffect } from 'react';

/** Loads a saved plugin's workflow into the builder; a new plugin has no id and loads nothing. */
const useLoadPlugin = (id: string | undefined) => {
    const { data: plugin, loading, error, reload } = useQuery(pluginRoutes.get, id ? { path: { pluginId: id } } : null);
    const loadWorkflow = usePluginBuilderStore((state) => state.loadWorkflow);
    const accessDenied = isAccessDeniedError(error);

    useEffect(() => {
        if (plugin) {
            loadWorkflow(plugin.workflow);
        }
    }, [plugin, loadWorkflow]);

    return {
        isLoading: Boolean(id) && loading && plugin === null,
        accessDenied,
        accessDeniedMessage: accessDenied ? resolveErrorTitle(error, undefined, pluginCopy) : undefined,
        // A saved plugin that could not be read: the builder must not open empty as if it were new.
        loadErrorMessage: id && error && !accessDenied && plugin === null
            ? resolveErrorTitle(error, 'It may have been deleted, or the server did not answer.', pluginCopy)
            : undefined,
        reload
    };
};

export default useLoadPlugin;
