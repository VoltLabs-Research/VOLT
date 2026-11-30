import { usePluginCatalogQuery } from './catalog-query';

/** Loads the team's plugin catalog while the caller is on screen. */
export const useEnsurePluginCatalogLoaded = (enabled = true) => {
    usePluginCatalogQuery(enabled);
};
