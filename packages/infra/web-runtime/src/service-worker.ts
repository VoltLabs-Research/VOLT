// The service worker of a web client running its local stack: what the page asks of the backend (its
// API, and URLs on loopback hosts, which the server hands out for the daemon's object gateway) is
// relayed to the stack over the loopback network, through the page that asked, which hosts the
// backends' workers. Responses from the network get the COOP/COEP headers that make
// the page cross-origin isolated, which the backends' SharedArrayBuffers need, wherever it is hosted.
import { connectLoopbackThrough, isLoopbackHost, type MessageTarget } from './platform/loopback';
import { bodyLength, isRefused, loopbackFetch } from './platform/fetch';
import { DEFAULT_SERVER_PORT, serverOriginFor } from '@volt/local-stack/defaults';

// The parts of ServiceWorkerGlobalScope used here (the WebWorker lib cannot be combined with DOM).
interface FetchEvent extends Event {
    request: Request;
    clientId: string;
    respondWith(response: Promise<Response>): void;
}

interface WindowClient extends MessageTarget {
    type: 'window' | 'worker' | 'sharedworker';
}

interface ServiceWorkerScope {
    addEventListener(type: 'install', listener: () => void): void;
    addEventListener(type: 'activate', listener: (event: Event & { waitUntil(promise: Promise<unknown>): void }) => void): void;
    addEventListener(type: 'fetch', listener: (event: FetchEvent) => void): void;
    skipWaiting(): Promise<void>;
    clients: {
        claim(): Promise<void>;
        get(id: string): Promise<WindowClient | undefined>;
        matchAll(options: { type: 'window' }): Promise<WindowClient[]>;
    };
}

const scope = globalThis as unknown as ServiceWorkerScope;

// The paths of the page's origin that the client sends to its backend. Its websockets never come
// here (a service worker sees no websocket): the page opens them over the loopback network
// (host/page-websocket.ts).
const SERVER_PATHS = ['/api/'];

const serverOrigin = serverOriginFor(DEFAULT_SERVER_PORT);

const isolate = (response: Response): Response => {
    if(response.type === 'opaque' || response.type === 'opaqueredirect'){
        return response;
    }
    const headers = new Headers(response.headers);
    headers.set('Cross-Origin-Opener-Policy', 'same-origin');
    headers.set('Cross-Origin-Embedder-Policy', 'credentialless');
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
};

// The page hosting the stack: the one that made the request, or, for a request from one of its
// workers, a page of this origin.
const hostOf = async (clientId: string): Promise<WindowClient | undefined> => {
    const client = clientId ? await scope.clients.get(clientId) : undefined;
    if(client?.type === 'window'){
        return client;
    }
    return (await scope.clients.matchAll({ type: 'window' }))[0];
};

// `machine`: the target is a loopback URL, which is the machine's own when no program of the page
// listens on its port (a refused connection), and is then fetched from the network.
const relay = async (event: FetchEvent, target: URL, machine = false): Promise<Response> => {
    const host = await hostOf(event.clientId);
    if(!host){
        return new Response('No page of this origin is running the local stack', { status: 503 });
    }
    const request = event.request;
    // A page's request bodies have a length, which the browser keeps from the worker's headers; the
    // body read whole has it again (servers that store what they receive require it).
    const body = request.method !== 'GET' && request.method !== 'HEAD' ? await request.arrayBuffer() : undefined;
    const forwarded = new Request(target, {
        method: request.method,
        headers: request.headers,
        body,
        redirect: 'manual',
        signal: request.signal
    });
    try{
        return await loopbackFetch(forwarded, connectLoopbackThrough(host), bodyLength(body));
    }catch(error){
        if(!machine || !isRefused(error)){
            throw error;
        }
        return fetch(new Request(target, { method: request.method, headers: request.headers, body, signal: request.signal }));
    }
};

scope.addEventListener('install', () => {
    void scope.skipWaiting();
});

scope.addEventListener('activate', (event) => {
    event.waitUntil(scope.clients.claim());
});

scope.addEventListener('fetch', (event) => {
    const url = new URL(event.request.url);
    if(url.origin === location.origin && SERVER_PATHS.some((prefix) => url.pathname.startsWith(prefix))){
        event.respondWith(relay(event, new URL(`${url.pathname}${url.search}`, serverOrigin)));
    }else if(isLoopbackHost(url.hostname) && url.origin !== location.origin){
        event.respondWith(relay(event, url, true));
    }else if(url.origin === location.origin){
        event.respondWith(fetch(event.request).then(isolate));
    }
});
