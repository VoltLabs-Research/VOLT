// Temporary: the daemon link's socket.io host, until gw-daemon moves it to a Readable gateway.
import { type Socket } from 'socket.io';

export default class SocketIOEmitter {
    private sockets: Map<string, Socket> = new Map();

    registerConnection(socket: Socket): void{
        this.sockets.set(socket.id, socket);
    }

    unregisterConnection(socketId: string): void{
        this.sockets.delete(socketId);
    }

    emitToSocket(
        socketId: string,
        event: string,
        data: unknown
    ): void {
        this.sockets.get(socketId)?.emit(event, data);
    }
}

export const socketIOEmitter = new SocketIOEmitter();
