// Temporary: the daemon link's socket.io host, until gw-daemon moves it to a Readable gateway. The web app
// is on the Readable channel; this serves the daemons only, which connect as guests and register after.
import type { ISocketModule } from '@modules/socket/socket/ISocketModule';
import { socketIOEmitter } from '@modules/socket/services/SocketIOEmitter';
import { socketIOEventRegistry } from '@modules/socket/services/SocketIOEventRegistry';
import { toSocketConnection } from '@modules/socket/socket/SocketConnectionMapper';
import logger from '@shared/logger';
import type http from 'http';
import { Server, type Socket } from 'socket.io';

const SOCKET_GATEWAY_CLOSE_TIMEOUT_MS = 1_500;

export class SocketGateway{
    private io?: Server;
    private modules: ISocketModule[] = [];

    register(module: ISocketModule): this{
        this.modules.push(module);
        return this;
    }

    // `upgrades` is what the server hands /socket.io upgrades to; the daemons connect over websocket only.
    async initialize(upgrades: http.Server): Promise<Server>{
        if(this.io) return this.io;

        for(const module of this.modules){
            await module.onInit();
        }

        // attach(), not the constructor: the constructor reads a target with no listen() as its options.
        this.io = new Server({
            transports: ['websocket'],
            serveClient: false,
            pingTimeout: 20_000,
            pingInterval: 10_000,
            maxHttpBufferSize: 512 * 1024 * 1024
        }).attach(upgrades);
        this.io.on('connection', (socket: Socket) => this.handleConnection(socket));
        return this.io;
    }

    private handleConnection(socket: Socket): void{
        logger.info(`@socket-gateway - daemon socket connected socketId=${socket.id}`);

        socketIOEmitter.registerConnection(socket);
        socketIOEventRegistry.registerConnection(socket);

        const connection = toSocketConnection(socket);
        for(const module of this.modules){
            module.onConnection(connection);
        }

        socketIOEventRegistry.onDisconnect(socket.id, () => {
            socketIOEmitter.unregisterConnection(socket.id);
            socketIOEventRegistry.unregisterConnection(socket.id);
            logger.info(`@socket-gateway - daemon socket disconnected socketId=${socket.id}`);
        });
    }

    async close(): Promise<void>{
        try{
            await Promise.all(this.modules.map((module) => module.onShutdown()));
        }catch(error: unknown){
            logger.error(`@socket-gateway - module shutdown error: ${error}`);
        }

        const io = this.io;
        this.io = undefined;
        if(!io) return;

        io.disconnectSockets(true);
        await new Promise<void>((resolve) => {
            const timeout = setTimeout(resolve, SOCKET_GATEWAY_CLOSE_TIMEOUT_MS);
            timeout.unref();
            io.close(() => {
                clearTimeout(timeout);
                resolve();
            });
        });
    }
}

const socketGateway = new SocketGateway();

export default socketGateway;
