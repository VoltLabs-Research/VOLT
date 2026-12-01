// The page's WebSocket while it hosts the stack. A page cannot open a websocket to a server that
// lives in its own workers, and the service worker relays HTTP only, so the sockets the web client
// opens to its backend (its live channel at /api/socket, the notebooks' Jupyter proxy) go over the
// loopback network instead, as do sockets to the loopback URLs the server hands out. Anything else
// is the browser's own.
import { isLoopbackUrl } from '../platform/loopback';
import { routedWebSocket } from '../platform/loopback-websocket';

// The paths of the page's origin that are the backend's, as the service worker relays them.
const SERVER_PATHS = ['/api/'];

const isPageOrigin = (url: URL): boolean => url.host === location.host
    && (url.protocol === 'wss:' || url.protocol === 'ws:' || url.protocol === location.protocol);

export const installPageWebSocket = (serverOrigin: string): void => {
    const WebSocket = routedWebSocket((url) => {
        if(isPageOrigin(url) && SERVER_PATHS.some((prefix) => url.pathname.startsWith(prefix))){
            return new URL(`${url.pathname}${url.search}`, serverOrigin);
        }
        return isLoopbackUrl(url) ? url : null;
    });
    Object.assign(globalThis, { WebSocket });
};
