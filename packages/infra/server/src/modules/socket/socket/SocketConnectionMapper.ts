// Temporary: the daemon link's socket.io host, until gw-daemon moves it to a Readable gateway.
import type { ISocketConnection } from '@modules/socket/socket/ISocketModule';
import type { Socket } from 'socket.io';

export const toSocketConnection = (socket: Socket): ISocketConnection => ({
    id: socket.id,
    nativeSocket: socket
});
