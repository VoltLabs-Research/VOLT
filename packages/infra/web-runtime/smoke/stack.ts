// Stack smoke page: brings up the browser's local stack as the web client does (server, provisioning,
// daemon, default plugins) and checks the server sees the provisioned cluster connected.
import { startBrowserStack } from '../src/host/browser-stack';
import { BrowserStackStore } from '../src/host/browser-stack-store';

const report = (step: string, value: unknown): void => console.log(`SMOKE ${step} ${JSON.stringify(value)}`);

// The web client's live channel, opened from this page as readable-react opens it: the page's own
// origin, the session's token as the subprotocol. Answers the reply to the request, with the types
// of the frames pushed before it, or the close.
const askChannel = (token: string, frame: { type: string; id: number; [field: string]: unknown }): Promise<unknown> => new Promise((resolve) => {
    const socket = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/socket`, token);
    const pushed: string[] = [];
    socket.onopen = () => socket.send(JSON.stringify(frame));
    socket.onmessage = (event: MessageEvent<string>) => {
        const received = JSON.parse(event.data) as { type?: string; re?: number };
        if(received.re !== frame.id){
            pushed.push(String(received.type));
            return;
        }
        resolve({ reply: received, pushed });
        socket.close();
    };
    socket.onclose = (event) => resolve({ closed: event.code, reason: event.reason });
});

const run = async (): Promise<void> => {
    const { state, plugins, serverOrigin } = await startBrowserStack({
        runtimeUrl: new URL('../', import.meta.url),
        clientOrigin: location.origin,
        store: new BrowserStackStore('volt-smoke-stack.json'),
        storagePrefix: 'volt-smoke-stack',
        phase: async (id, phaseRun) => {
            const result = await phaseRun();
            report(id, 'done');
            return result;
        }
    });
    report('cluster', { teamId: state.teamId, teamClusterId: state.teamClusterId });
    // A daemon command over the daemon's gateway: the server asks the daemon for its queues.
    const snapshot = await fetch(`${serverOrigin}/api/teams/${state.teamId}/clusters/${state.teamClusterId}/runtime-snapshot`, {
        headers: { authorization: `Bearer ${state.authToken}` }
    });
    const { data } = await snapshot.json() as { data: { daemonQueues: Array<{ name?: string }> } };
    report('daemon-command', { status: snapshot.status, daemonQueues: data.daemonQueues.length });
    report('channel', await askChannel(state.authToken, { type: 'subscribe_to_team', id: 1, teamId: state.teamId }));
    report('channel-refusal', await askChannel('not-a-token', { type: 'subscribe_to_team', id: 1, teamId: state.teamId }));
    await plugins;
    report('done', true);
};

run().catch((error: Error) => report('error', error.stack ?? error.message));
