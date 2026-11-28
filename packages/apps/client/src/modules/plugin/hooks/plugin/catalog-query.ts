import { useQuery } from '@tanstack/react-query';
import pluginService from '@/modules/plugin/api/services/plugin-service';
import { pageInfo } from '@voltstack/voltclient';
import type { Plugin } from '@volt/contracts/modules/plugin/plugin';
import type { QueryOptions } from '@/shared/query/create-query';

export const PLUGIN_CATALOG_ALL_QUERY_KEY = ['plugins', 'all'] as const;

const fetchAllPlugins = async (): Promise<Plugin[]> => {
    const PAGE_SIZE = 100;
    let page = 1;
    const allPlugins: Plugin[] = [];
    let hasMore = false;

    do {
        const response = await pluginService.getAll({
            page,
            limit: PAGE_SIZE
        });
        allPlugins.push(...response.items);
        hasMore = pageInfo(response.meta).hasMore;
        page += 1;
    } while (hasMore);

    return allPlugins;
};

export const usePluginCatalogQuery = (options?: QueryOptions<Plugin[]>) => {
    return useQuery<Plugin[], Error, Plugin[]>({
        queryKey: PLUGIN_CATALOG_ALL_QUERY_KEY,
        queryFn: fetchAllPlugins,
        ...options
    });
};
