// Temporary: the daemon link's socket.io host, until gw-daemon moves it to a Readable gateway.
import type { Socket } from 'socket.io';

export interface ISocketConnection {
    readonly id: string;
    nativeSocket?: Socket;
}

export type SocketEventHandler<T = unknown, TResult = unknown> = (
    connection: ISocketConnection,
    payload: T
) => TResult | Promise<TResult>;

export interface ISocketModule {
    readonly name: string;

    onInit(): void | Promise<void>;

    onConnection(connection: ISocketConnection): void;

    onShutdown(): Promise<void>;
}
