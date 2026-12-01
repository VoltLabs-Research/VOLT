import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { ReverseChannelBridge, type ReverseChannelBridgeLink } from '../src/reverse-channel/ReverseChannelBridge';
import type { DaemonLinkCommandHandler } from '../src/link/DaemonLink';
import type { TeamClusterDaemonCommandRequest, TeamClusterDaemonInboundMessage } from '../src/contracts/reverseChannel';
import type { CommandResult } from '../src/reverse-channel/types';

class FakeLink implements ReverseChannelBridgeLink {
    handler: DaemonLinkCommandHandler | null = null;
    readonly listeners: Array<(message: TeamClusterDaemonInboundMessage) => void> = [];
    readonly streams: Array<{ streamId: string; chunks: Uint8Array[] }> = [];

    answerCommands(handler: DaemonLinkCommandHandler): () => void {
        this.handler = handler;
        return () => undefined;
    }

    onMessage(listener: (message: TeamClusterDaemonInboundMessage) => void): () => void {
        this.listeners.push(listener);
        return () => undefined;
    }

    async sendStream(streamId: string, source: AsyncIterable<Uint8Array>): Promise<void> {
        const chunks: Uint8Array[] = [];
        for await (const chunk of source) chunks.push(chunk);
        this.streams.push({ streamId, chunks });
    }

    ask(request: TeamClusterDaemonCommandRequest) {
        return this.handler!(request);
    }
}

const bound = (bridge: ReverseChannelBridge): FakeLink => {
    const link = new FakeLink();
    bridge.bindToLink(link);
    return link;
};

describe('ReverseChannelBridge command dispatch', () => {
    it('routes a command to its handler and answers ok', async () => {
        const bridge = new ReverseChannelBridge();
        bridge.registerHandler('runtime.uninstall', {
            handle: (): CommandResult => ({ data: { removed: true }, status: 202 })
        });

        const { answer, body } = await bound(bridge).ask({ command: 'runtime.uninstall', responseType: 'json', payload: {} });

        assert.equal(answer.ok, true);
        assert.equal(answer.status, 202);
        assert.deepEqual(answer.data, { removed: true });
        assert.equal(body, undefined);
    });

    it('answers a buffer command with the body as bytes', async () => {
        const bridge = new ReverseChannelBridge();
        bridge.registerHandler('object.read', { handle: () => ({ body: Uint8Array.from([7, 8]) }) });

        const { answer, body } = await bound(bridge).ask({ command: 'object.read', responseType: 'buffer' });

        assert.equal(answer.ok, true);
        assert.deepEqual(body, Uint8Array.from([7, 8]));
    });

    it('streams a stream answer under the id the server chose', async () => {
        const bridge = new ReverseChannelBridge();
        bridge.registerHandler('object.stream', {
            handle: () => ({
                stream: new ReadableStream<Uint8Array>({
                    start(controller) {
                        controller.enqueue(Uint8Array.from([1]));
                        controller.enqueue(Uint8Array.from([2]));
                        controller.close();
                    }
                })
            })
        });
        const link = bound(bridge);

        const { answer } = await link.ask({ command: 'object.stream', responseType: 'stream', streamId: 's1' });
        await new Promise((resolve) => setImmediate(resolve));
        await new Promise((resolve) => setImmediate(resolve));

        assert.equal(answer.ok, true);
        assert.deepEqual(link.streams, [{ streamId: 's1', chunks: [Uint8Array.from([1]), Uint8Array.from([2])] }]);
    });

    it('answers 404 for an unknown command', async () => {
        const { answer } = await bound(new ReverseChannelBridge()).ask({ command: 'does.not.exist', responseType: 'json' });

        assert.equal(answer.ok, false);
        assert.equal(answer.status, 404);
        assert.equal(answer.error, 'DaemonCommand::Unknown:does.not.exist');
    });

    it('answers a refusal with its code and status', async () => {
        const bridge = new ReverseChannelBridge();
        bridge.registerHandler('trajectory.clone', { handle: () => ({ status: 400, error: 'DaemonTrajectory::CloneInvalidTimestep' }) });

        const { answer } = await bound(bridge).ask({ command: 'trajectory.clone', responseType: 'json' });

        assert.deepEqual(answer, { ok: false, status: 400, error: 'DaemonTrajectory::CloneInvalidTimestep' });
    });

    it('answers 500 and notifies on handler error', async () => {
        const bridge = new ReverseChannelBridge();
        const errors: unknown[] = [];
        bridge.onError((err) => errors.push(err));
        bridge.registerHandler('runtime.boom', {
            handle: () => {
                throw new Error('handler exploded');
            }
        });

        const { answer } = await bound(bridge).ask({ command: 'runtime.boom', responseType: 'json' });

        assert.equal(answer.ok, false);
        assert.equal(answer.status, 500);
        assert.equal(answer.error, 'Server::Internal');
        assert.equal(errors.length, 1);
    });

    it('forwards inbound messages to onMessage subscribers', () => {
        const bridge = new ReverseChannelBridge();
        const received: unknown[] = [];
        bridge.onMessage((message) => received.push(message));
        const link = bound(bridge);

        const sessionInput: TeamClusterDaemonInboundMessage = { type: 'session-input', sessionId: 's1', chunk: Uint8Array.from([0]), isBinary: false };
        link.listeners.forEach((listener) => listener(sessionInput));

        assert.deepEqual(received, [sessionInput]);
    });

    it('unregisters handlers', async () => {
        const bridge = new ReverseChannelBridge();
        bridge.registerHandler('runtime.x', { handle: () => ({ data: {} }) });
        bridge.unregisterHandler('runtime.x');

        const { answer } = await bound(bridge).ask({ command: 'runtime.x', responseType: 'json' });

        assert.equal(answer.status, 404);
    });
});
