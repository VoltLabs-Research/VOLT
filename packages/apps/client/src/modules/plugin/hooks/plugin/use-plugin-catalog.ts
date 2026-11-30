import { usePluginCatalogQuery } from './catalog-query';
import { useCallback } from 'react';
import type { Plugin } from '@volt/contracts/modules/plugin/plugin';

const PLUGIN_STALE_MS = 5 * 60 * 1000;

const usePluginCatalog = () => {
    // A plugin the canvas reads through its own access (a shared trajectory's, say) may not be in
    // the team's catalog, so it is asked for by id.
    const ensurePluginById = useCallback(async (id: string): Promise<Plugin | null> => {
        if (!id) return null;

        const { fetchPluginById } = await import('./queries');
        return fetchPluginById({ pluginId: id }, { staleTime: PLUGIN_STALE_MS });
    }, []);

    return { ensurePluginById };
};

export default usePluginCatalog;

/** Loads the team's plugin catalog while the caller is on screen. */
export const useEnsurePluginCatalogLoaded = (enabled = true) => {
    usePluginCatalogQuery(enabled);
};
