import { SOCKET_TEAM_EVENTS } from '@/modules/socket/events/team';
import { SOCKET_PLUGIN_EVENTS } from '@/modules/socket/events/plugin';
import useSocketRefresh from '@/shared/ui/hooks/use-socket-refresh';
import { pluginRoutes } from '@volt/contracts/modules/plugin/routes';
import { teamRoutes } from '@volt/contracts/modules/team/routes';

const TEAM_EVENTS = [SOCKET_TEAM_EVENTS.CREATED, SOCKET_TEAM_EVENTS.DELETED];
const TEAM_RESOURCES = [teamRoutes.listUserTeams];

// The sidebar and the canvas read the plugin catalog, which grows while the default plugins
// install behind a local stack that is already serving the app.
const PLUGIN_EVENTS = [SOCKET_PLUGIN_EVENTS.CREATED, SOCKET_PLUGIN_EVENTS.DELETED];
const PLUGIN_RESOURCES = [pluginRoutes.list];

const useGlobalSocketCacheSync = (): void => {
    useSocketRefresh(TEAM_EVENTS, TEAM_RESOURCES);
    useSocketRefresh(PLUGIN_EVENTS, PLUGIN_RESOURCES);
};

export default useGlobalSocketCacheSync;
