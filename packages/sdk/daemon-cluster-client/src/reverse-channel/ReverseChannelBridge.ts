import { REVERSE_CHANNEL } from '../contracts/reverseChannel';
import { DaemonClientError } from '../errors/DaemonClientError';
import type { DaemonLink, DaemonLinkCommandReply } from '../link/DaemonLink';
import type { ReverseChannelHandler } from './ReverseChannelHandler';
import type { CommandResult } from './types';
import type {
    TeamClusterDaemonCommandRequest,
    TeamClusterDaemonInboundMessage
} from '../contracts/reverseChannel';

// The link a bridge answers on: what DaemonLink offers, narrowed so a test can stand in for it.
export type ReverseChannelBridgeLink = Pick<DaemonLink, 'answerCommands' | 'onMessage' | 'sendStream'>;

const readChunks = async function* (stream: ReadableStream<Uint8Array>): AsyncGenerator<Uint8Array> {
    const reader = stream.getReader();
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) return;
            yield value;
        }
    } finally {
        // Reached early when the server stops taking chunks: the source stops producing too.
        await reader.cancel().catch(() => undefined);
    }
};

export class ReverseChannelBridge {
    private readonly handlers = new Map<string, ReverseChannelHandler>();
    private readonly messageListeners: Array<(message: TeamClusterDaemonInboundMessage) => void> = [];
    private readonly errorListeners: Array<(err: DaemonClientError) => void> = [];

    registerHandler(command: string, handler: ReverseChannelHandler): void {
        this.handlers.set(command, handler);
    }

    unregisterHandler(command: string): void {
        this.handlers.delete(command);
    }

    onMessage(listener: (message: TeamClusterDaemonInboundMessage) => void): void {
        this.messageListeners.push(listener);
    }

    onError(listener: (err: DaemonClientError) => void): void {
        this.errorListeners.push(listener);
    }

    bindToLink(link: ReverseChannelBridgeLink): void {
        link.answerCommands((request) => this.handleCommand(link, request));
        link.onMessage((message) => {
            for (const listener of this.messageListeners) {
                listener(message);
            }
        });
    }

    cleanup(): void {
    }

    private async handleCommand(link: ReverseChannelBridgeLink, request: TeamClusterDaemonCommandRequest): Promise<DaemonLinkCommandReply> {
        const handler = this.handlers.get(request.command);
        if (!handler) {
            return { answer: { ok: false, status: 404, error: `DaemonCommand::Unknown:${request.command}` } };
        }

        let result: CommandResult;
        try {
            result = await handler.handle(request.payload, { command: request.command });
        } catch (error: unknown) {
            const clientError = DaemonClientError.handlerError(request.command, error);
            this.notifyError(clientError);
            return { answer: { ok: false, status: 500, error: 'Server::Internal' } };
        }

        if (result.error) {
            return { answer: { ok: false, status: result.status ?? 500, error: result.error } };
        }

        const status = result.status ?? 200;
        const headers = result.headers;

        if (request.responseType === REVERSE_CHANNEL.ResponseType.Stream && result.stream && request.streamId) {
            const streamId = request.streamId;
            // The chunks follow the answer under the stream id the server chose and holds them by.
            setImmediate(() => {
                link.sendStream(streamId, readChunks(result.stream!)).catch((error: unknown) => {
                    this.notifyError(DaemonClientError.handlerError(request.command, error));
                });
            });
            return { answer: { ok: true, status, headers } };
        }

        if (request.responseType === REVERSE_CHANNEL.ResponseType.Buffer && result.body) {
            return { answer: { ok: true, status, headers }, body: result.body };
        }

        return { answer: { ok: true, status, headers, data: result.data } };
    }

    private notifyError(error: DaemonClientError): void {
        for (const listener of this.errorListeners) {
            listener(error);
        }
    }
};
