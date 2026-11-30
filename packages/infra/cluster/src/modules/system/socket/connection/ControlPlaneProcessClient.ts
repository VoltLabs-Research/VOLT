import { errorMessage } from '@shared/utilities/error-message';
import { randomUUID } from 'node:crypto';
import { PlaneProcessSupervisor } from '@shared/planes/PlaneProcessSupervisor';
import type { ChildProcess } from 'node:child_process';
import type { DaemonConfig } from '@core/config/daemon';
import {
    REVERSE_CHANNEL,
    type CommandResult,
    type HandlerContext,
    type ReverseChannelHandler
} from '@voltstack/daemon-cluster-client';
import type {
    ReverseChannelInboundMessage,
    ReverseChannelOutboundMessage
} from '@shared/contracts/channel/binary-messages';
import type {
    ControlPlaneChildMessage,
    ControlPlaneParentMessage
} from '@shared/contracts/channel/control-plane-ipc';

interface PendingSendCommand {
    resolve: (value: unknown) => void;
    reject: (error: Error) => void;
}

type InboundCommand = Extract<ControlPlaneChildMessage, { type: 'inbound-command' }>;
type CommandResponse = Extract<ControlPlaneParentMessage, { type: 'command-response' }>;

const CONTROL_PROCESS_RESTART_DELAY_MS = 2_000;
const CONTROL_CONNECT_TIMEOUT_MS = 30_000;

export class ControlPlaneProcessClient extends PlaneProcessSupervisor {
    private ready = false;
    private connectWaiters: Array<{ resolve: () => void; reject: (error: Error) => void }> = [];
    private readonly handlers = new Map<string, ReverseChannelHandler>();
    private readonly messageListeners: Array<(message: ReverseChannelInboundMessage) => void> = [];
    private readonly connectedListeners: Array<() => void> = [];
    private readonly disconnectedListeners: Array<(reason: string) => void> = [];
    private readonly errorListeners: Array<(error: Error) => void> = [];
    private readonly pendingSendCommands = new Map<string, PendingSendCommand>();
    private readonly streamReaders = new Map<string, ReadableStreamDefaultReader<Uint8Array>>();

    constructor(private readonly config: DaemonConfig) {
        super({
            label: 'control-plane',
            script: 'control-plane',
            restartDelayMs: CONTROL_PROCESS_RESTART_DELAY_MS,
            env: { TEAM_CLUSTER_CONTROL_PLANE: '1' },
            advancedSerialization: true
        });
    }

    connect(): Promise<void> {
        if (!this.child) {
            this.stopping = false;
            this.spawnProcess();
        }

        if (this.ready) {
            return Promise.resolve();
        }

        return new Promise((resolve, reject) => {
            const timeout = setTimeout(() => {
                reject(new Error(`Control plane did not register within ${CONTROL_CONNECT_TIMEOUT_MS / 1000}s`));
            }, CONTROL_CONNECT_TIMEOUT_MS);
            timeout.unref();

            this.connectWaiters.push({
                resolve: () => {
                    clearTimeout(timeout);
                    resolve();
                },
                reject: (error) => {
                    clearTimeout(timeout);
                    reject(error);
                }
            });
        });
    }

    disconnect(): void {
        this.ready = false;
        this.stopProcess();
    }

    sendCommand<T = unknown>(command: string, payload?: object, timeout?: number): Promise<T | undefined> {
        const child = this.child;
        if (!child || !child.connected || !this.ready) {
            return Promise.reject(new Error('Control socket is not ready'));
        }

        const ipcRequestId = randomUUID();
        return new Promise((resolve, reject) => {
            this.pendingSendCommands.set(ipcRequestId, {
                resolve: (value) => resolve(value as T | undefined),
                reject
            });
            this.sendToChild({
                type: 'send-command',
                ipcRequestId,
                command,
                payload,
                timeoutMs: timeout
            });
        });
    }

    emit(message: ReverseChannelOutboundMessage): void {
        const child = this.child;
        if (!child || !child.connected || !this.ready) {
            throw new Error('Control socket is not ready');
        }
        this.sendToChild({
            type: 'emit',
            message
        });
    }

    isReady(): boolean {
        return this.ready;
    }

    registerHandler(command: string, handler: ReverseChannelHandler): this {
        this.handlers.set(command, handler);
        return this;
    }

    onMessage(cb: (message: ReverseChannelInboundMessage) => void): this {
        this.messageListeners.push(cb);
        return this;
    }

    onConnected(cb: () => void): this {
        this.connectedListeners.push(cb);
        return this;
    }

    onDisconnected(cb: (reason: string) => void): this {
        this.disconnectedListeners.push(cb);
        return this;
    }

    onError(cb: (error: Error) => void): this {
        this.errorListeners.push(cb);
        return this;
    }

    getTeamClusterId(): string {
        return this.config.teamClusterId;
    }

    getDaemonPassword(): string {
        return this.config.daemonPassword;
    }

    protected override onProcessSpawned(child: ChildProcess): void {
        child.on('message', (message) => {
            void this.handleChildMessage(message as ControlPlaneChildMessage);
        });
    }

    protected override onProcessError(error: Error): void {
        this.notifyError(error);
    }

    protected override onProcessExit(code: number | null, signal: NodeJS.Signals | null): void {
        this.setDisconnected(`exit:${signal ?? code ?? 'unknown'}`);
    }

    private async handleChildMessage(message: ControlPlaneChildMessage): Promise<void> {
        switch (message.type) {
            case 'connected':
                this.ready = true;
                for (const waiter of this.connectWaiters.splice(0)) {
                    waiter.resolve();
                }
                for (const listener of this.connectedListeners) {
                    listener();
                }
                return;

            case 'disconnected':
                this.setDisconnected(message.reason);
                return;

            // The server refused the daemon's credentials; the link does not retry them.
            case 'refused': {
                const error = new Error(`VoltCloud refused the daemon credentials: ${message.message}`);
                for (const waiter of this.connectWaiters.splice(0)) {
                    waiter.reject(error);
                }
                this.notifyError(error);
                return;
            }

            case 'error':
                this.notifyError(new Error(message.message));
                return;

            case 'inbound-message':
                for (const listener of this.messageListeners) {
                    listener(message.message as ReverseChannelInboundMessage);
                }
                return;

            case 'send-command-result': {
                const pending = this.pendingSendCommands.get(message.ipcRequestId);
                if (!pending) return;
                this.pendingSendCommands.delete(message.ipcRequestId);
                if (message.ok) {
                    pending.resolve(message.data);
                } else {
                    pending.reject(new Error(message.message ?? 'Control command failed'));
                }
                return;
            }

            case 'inbound-command':
                await this.handleInboundCommand(message);
                return;

            case 'stream-pull':
                await this.pullStream(message.streamId);
                return;

            case 'stream-cancel':
                await this.streamReaders.get(message.streamId)?.cancel(message.message).catch(() => undefined);
                this.streamReaders.delete(message.streamId);
                return;
        }
    }

    private async handleInboundCommand(message: InboundCommand): Promise<void> {
        const { ipcRequestId, command } = message;

        const handler = this.handlers.get(command);
        if (!handler) {
            this.sendCommandResponse(ipcRequestId, {
 ok: false, status: 404, message: `Unknown daemon command: ${command}` 
});
            return;
        }

        try {
            const result = await handler.handle(message.payload, { command } satisfies HandlerContext);
            this.respond(message, result);
        } catch (error) {
            const messageText = errorMessage(error);
            this.notifyError(new Error(`Handler error for command ${command}: ${messageText}`));
            this.sendCommandResponse(ipcRequestId, {
 ok: false, status: 500, message: messageText 
});
        }
    }

    private respond(message: InboundCommand, result: CommandResult): void {
        const status = result.status ?? 200;
        const headers = result.headers;

        if (result.stream) {
            if (message.responseType !== REVERSE_CHANNEL.ResponseType.Stream || !message.streamId) {
                void result.stream.cancel().catch(() => undefined);
                this.sendCommandResponse(message.ipcRequestId, {
                    ok: false,
                    status: 406,
                    message: `Command "${message.command}" answers with a stream, which the request did not ask for`
                });
                return;
            }

            this.streamReaders.set(message.streamId, result.stream.getReader());
            this.sendCommandResponse(message.ipcRequestId, {
 ok: true, status, headers 
}, { streamId: message.streamId });
            return;
        }

        if (result.body) {
            this.sendCommandResponse(message.ipcRequestId, {
 ok: true, status, headers 
}, { body: result.body });
            return;
        }

        this.sendCommandResponse(message.ipcRequestId, {
            ok: true,
            status,
            headers,
            data: {
                status: 'success',
                data: result.data
            }
        });
    }

    // The child asks for each chunk once the server has room for it.
    private async pullStream(streamId: string): Promise<void> {
        const reader = this.streamReaders.get(streamId);
        if (!reader) {
            this.sendToChild({
 type: 'stream-end', streamId, error: 'Stream is gone' 
});
            return;
        }

        try {
            const { done, value } = await reader.read();
            if (done) {
                this.streamReaders.delete(streamId);
                this.sendToChild({
 type: 'stream-end', streamId 
});
                return;
            }
            this.sendToChild({
 type: 'stream-chunk', streamId, chunk: value 
});
        } catch (error) {
            this.streamReaders.delete(streamId);
            this.sendToChild({
 type: 'stream-end', streamId, error: errorMessage(error) 
});
        }
    }

    private sendCommandResponse(
        ipcRequestId: string,
        answer: CommandResponse['answer'],
        extra: Pick<CommandResponse, 'body' | 'streamId'> = {}
    ): void {
        this.sendToChild({
            type: 'command-response',
            ipcRequestId,
            answer,
            ...extra
        });
    }

    private sendToChild(message: ControlPlaneParentMessage): void {
        this.child?.send(message);
    }

    private setDisconnected(reason: string): void {
        if (!this.ready && this.connectWaiters.length === 0) return;

        this.ready = false;
        for (const waiter of this.connectWaiters.splice(0)) {
            waiter.reject(new Error(`Control plane disconnected before registration: ${reason}`));
        }
        for (const [, pending] of this.pendingSendCommands) {
            pending.reject(new Error(`Control plane disconnected: ${reason}`));
        }
        this.pendingSendCommands.clear();
        for (const reader of this.streamReaders.values()) {
            void reader.cancel(reason).catch(() => undefined);
        }
        this.streamReaders.clear();
        for (const listener of this.disconnectedListeners) {
            listener(reason);
        }
    }

    private notifyError(error: Error): void {
        for (const listener of this.errorListeners) {
            listener(error);
        }
    }

}
