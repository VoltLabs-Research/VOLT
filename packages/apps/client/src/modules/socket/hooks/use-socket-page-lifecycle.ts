import { SOCKET_TEAM_EVENTS } from '@/modules/socket/events/team';
import socketService from '@/modules/socket/services/socket-service';
import teamSocketRoomService from '@/modules/socket/services/team-room-service';
import { useEffect } from 'react';

export default function useSocketPageLifecycle(): void {

    useEffect(() => {
        const handlePageExit = () => {
            const currentTeamId = teamSocketRoomService.getCurrentTeamId();

            if (currentTeamId && socketService.isConnected()) {
                socketService.emitWithoutAck(SOCKET_TEAM_EVENTS.LEAVE, { teamId: currentTeamId });
            }

            socketService.disconnect();
        };

        window.addEventListener('pagehide', handlePageExit);
        window.addEventListener('beforeunload', handlePageExit);

        return () => {
            window.removeEventListener('pagehide', handlePageExit);
            window.removeEventListener('beforeunload', handlePageExit);
        };
    }, []);
}
