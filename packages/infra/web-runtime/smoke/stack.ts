// Stack smoke page: brings up the browser's local stack as the web client does (server, provisioning,
// daemon, default plugins) and checks the server sees the provisioned cluster connected.
import { startBrowserStack } from '../src/host/browser-stack';
import { BrowserStackStore } from '../src/host/browser-stack-store';

const report = (step: string, value: unknown): void => console.log(`SMOKE ${step} ${JSON.stringify(value)}`);

// The web client's live channel, opened from this page as readable-react opens it: the page's own
// origin, the session's token as the subprotocol. Answers the first reply or the close.
const askChannel = (token: string, frame: object): Promise<unknown> => new Promise((resolve) => {
    const socket = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/socket`, token);
    socket.onopen = () => socket.send(JSON.stringify(frame));
    socket.onmessage = (event: MessageEvent<string>) => {
        resolve(JSON.parse(event.data));
        socket.close();
    };
    socket.onclose = (event) => resolve({ closed: event.code, reason: event.reason });
});

const run = async (): Promise<void> => {
    const { state, plugins } = await startBrowserStack({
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
    report('channel', await askChannel(state.authToken, { type: 'subscribe_to_team', id: 1, teamId: state.teamId }));
    report('channel-refusal', await askChannel('not-a-token', { type: 'subscribe_to_team', id: 1, teamId: state.teamId }));
    await plugins;
    report('done', true);
};

run().catch((error: Error) => report('error', error.stack ?? error.message));
