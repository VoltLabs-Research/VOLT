import useAllPages from '@/shared/ui/hooks/use-all-pages';
import { pluginRoutes } from '@volt/contracts/modules/plugin/routes';
import { updateData } from '@pollium/readable-react/query/data';
import type { Plugin } from '@volt/contracts/modules/plugin/plugin';

/**
 * The team's whole plugin catalog, read once and shared by every reader on screen: the sidebar,
 * the builder and the canvas. Waits while `enabled` is false.
 */
export const usePluginCatalogQuery = (enabled = true) => {
    return useAllPages(pluginRoutes.list, enabled ? {} : null);
};

/** Puts a plugin the api just answered into every loaded page of the catalog that holds it. */
export const syncPluginEntityCaches = (plugin: Plugin): void => {
    updateData(pluginRoutes.list, (page) => (
        page.items.some((each) => each._id === plugin._id)
            ? { ...page, items: page.items.map((each) => each._id === plugin._id ? plugin : each) }
            : undefined
    ));
};
