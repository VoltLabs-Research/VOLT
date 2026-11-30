// Temporary: the daemon link's socket.io host, until gw-daemon moves it to a Readable gateway.
import type {
    ISocketConnection,
    ISocketModule,
    SocketEventHandler
} from '@modules/socket/socket/ISocketModule';
import type SocketIOEmitter from '@modules/socket/services/SocketIOEmitter';
import type SocketIOEventRegistry from '@modules/socket/services/SocketIOEventRegistry';

export default abstract class BaseSocketModule implements ISocketModule{
    public abstract readonly name: string;

    constructor(
        protected readonly emitter: SocketIOEmitter,
        protected readonly eventRegistry: SocketIOEventRegistry
    ){}

    onInit(): void | Promise<void>{}

    abstract onConnection(connection: ISocketConnection): void;

    async onShutdown(): Promise<void>{}

    protected on<T = unknown, TResult = unknown>(
        socketId: string,
        event: string,
        handler: SocketEventHandler<T, TResult>
    ): void{
        this.eventRegistry.on(socketId, event, handler);
    }

    protected onDisconnect(
        socketId: string,
        handler: (connection: ISocketConnection) => void | Promise<void>
    ): void{
        this.eventRegistry.onDisconnect(socketId, handler);
    }

    protected emitToSocket(
        socketId: string,
        event: string,
        data: unknown
    ): void{
        this.emitter.emitToSocket(socketId, event, data);
    }
}
