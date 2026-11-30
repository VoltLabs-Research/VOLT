import socketService from './socket-service';
import teamSocketRoomService from './team-room-service';
import { session } from '@pollium/readable-react/session/session';

export const updateSocketAuthToken = (token: string | null): void => {
    socketService.updateAuth({ token: token ?? undefined });

    if (token) {
        socketService.connect().catch(() => undefined);
    }
};

export const refreshSocketSession = async (): Promise<void> => {
    const token = session.token;

    socketService.disconnect();
    socketService.updateAuth({ token: token ?? undefined });

    if (!token) {
        return;
    }

    await socketService.connect().catch(() => undefined);
};

export const clearSocketSession = (): void => {
    updateSocketAuthToken(null);
    teamSocketRoomService.unsubscribe();
    socketService.disconnect();
};
