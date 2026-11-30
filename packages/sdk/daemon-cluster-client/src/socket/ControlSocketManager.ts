import { DaemonClientError } from '../errors/DaemonClientError';
import { TEAM_CLUSTER_DAEMON_SOCKET_CHANNEL } from '../contracts/reverseChannel';
import { DaemonLink } from '../link/DaemonLink';
import type { SocketOptions } from './types';
import type { TeamClusterDaemonOutboundMessage } from '../contracts/reverseChannel';
import type { ReverseChannelBridge } from '../reverse-channel/ReverseChannelBridge';

interface ControlSocketManagerCallbacks {
    onConnected: () => void;
    onDisconnected: (reason: string) => void;
    onError: (err: DaemonClientError) => void;
};

const DEFAULT_COMMAND_TIMEOUT_MS = 30_000;
const TIMEOUT_CODE = 'Gateway::Timeout';

const errorCodeOf = (error: unknown): string => error instanceof Error ? error.message : String(error);

export class ControlSocketManager {
    private link: DaemonLink | null = null;
    private bridge: ReverseChannelBridge | null = null;

    constructor(
        private readonly serverUrl: string,
        private readonly socketOptions: SocketOptions,
        private readonly callbacks: ControlSocketManagerCallbacks
    ) {}

    // Resolves once the server has bound the control link to the cluster; rejects when it refuses
    // the credentials, which the link does not retry.
    connect(teamClusterId: string, daemonPassword: string): Promise<void> {
        this.disconnect();

        const link = new DaemonLink({
            serverUrl: this.serverUrl,
            teamClusterId,
            daemonPassword,
            plane: TEAM_CLUSTER_DAEMON_SOCKET_CHANNEL.Control,
            ...(this.socketOptions.queueLimit === undefined ? {} : { queueLimit: this.socketOptions.queueLimit })
        });
        this.link = link;
        this.bridge?.bindToLink(link);

        link.onLost((reason) => {
            this.bridge?.cleanup();
            this.callbacks.onDisconnected(reason);
        });
        link.onError((code) => {
            this.callbacks.onError(DaemonClientError.socketConnectionFailed(`Control link error: ${code}`));
        });

        return new Promise<void>((resolve, reject) => {
            link.onRegistered(() => {
                this.callbacks.onConnected();
                resolve();
            });
            link.onRefused((code) => {
                const error = DaemonClientError.socketConnectionFailed(`Control link refused: ${code}`);
                this.callbacks.onError(error);
                reject(error);
            });
        });
    }

    setBridge(bridge: ReverseChannelBridge): void {
        this.bridge = bridge;
        if (this.link) {
            bridge.bindToLink(this.link);
        }
    }

    disconnect(): void {
        this.link?.close();
        this.link = null;
    }

    async sendCommand<T>(command: string, payload?: object, timeoutMs?: number): Promise<T | undefined> {
        if (!this.link) {
            throw DaemonClientError.socketNotReady();
        }

        try {
            return await this.link.request<T>(command, payload, timeoutMs ?? DEFAULT_COMMAND_TIMEOUT_MS);
        } catch (error: unknown) {
            const code = errorCodeOf(error);
            if (code === TIMEOUT_CODE) {
                throw DaemonClientError.commandTimeout(command);
            }
            throw DaemonClientError.commandRejected(command, code);
        }
    }

    emit(message: TeamClusterDaemonOutboundMessage): void {
        if (!this.link?.send(message)) {
            throw DaemonClientError.emitFailed();
        }
    }

    isReady(): boolean {
        return this.link?.registered ?? false;
    }
};
