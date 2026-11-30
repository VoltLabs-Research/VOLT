import useSocketQueryInvalidation from '@/modules/socket/hooks/use-socket-query-invalidation';
import type { SocketInvalidationRule } from '@/modules/socket/hooks/use-socket-query-invalidation';
import { SOCKET_TEAM_EVENTS } from '@/modules/socket/events/team';
import { SOCKET_PLUGIN_EVENTS } from '@/modules/socket/events/plugin';
import { PLUGIN_CATALOG_ALL_QUERY_KEY } from '@/modules/plugin/hooks/plugin/catalog-query';
import useSocketRefresh from '@/shared/ui/hooks/use-socket-refresh';
import { teamRoutes } from '@volt/contracts/modules/team/routes';

const TEAM_EVENTS = [SOCKET_TEAM_EVENTS.CREATED, SOCKET_TEAM_EVENTS.DELETED];
const TEAM_RESOURCES = [teamRoutes.listUserTeams];

// The sidebar and the canvas read the plugin catalog, which grows while the default plugins
// install behind a local stack that is already serving the app.
const PLUGIN_CATALOG_RULES: SocketInvalidationRule[] = [
    {
        event: SOCKET_PLUGIN_EVENTS.CREATED,
        queryKeys: [PLUGIN_CATALOG_ALL_QUERY_KEY]
    },
    {
        event: SOCKET_PLUGIN_EVENTS.DELETED,
        queryKeys: [PLUGIN_CATALOG_ALL_QUERY_KEY]
    }
];

const useGlobalSocketCacheSync = (): void => {
    useSocketRefresh(TEAM_EVENTS, TEAM_RESOURCES);
    useSocketQueryInvalidation(PLUGIN_CATALOG_RULES);
};

export default useGlobalSocketCacheSync;
