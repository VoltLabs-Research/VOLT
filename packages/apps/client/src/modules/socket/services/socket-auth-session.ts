import socketService from './socket-service';
import teamSocketRoomService from './team-room-service';

// The server reads the user's teams when the socket connects; a team joined since (an invitation, the
// first team of onboarding) is added to that snapshot here, so the team's rooms let the socket in.
export const refreshSocketSession = async (): Promise<void> => {
    await socketService.emit('session:refresh').catch(() => undefined);
};

// The channel follows the session's token by itself; signing out lets go of it altogether.
export const clearSocketSession = (): void => {
    teamSocketRoomService.unsubscribe();
    socketService.disconnect();
};
