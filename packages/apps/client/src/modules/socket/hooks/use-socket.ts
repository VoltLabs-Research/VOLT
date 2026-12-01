import socketService, { type SocketService } from '../services/socket-service';

const useSocket = (): SocketService => {
    return socketService;
};

export default useSocket;
