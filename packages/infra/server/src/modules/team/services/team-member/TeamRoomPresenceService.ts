import { browserRealtime } from '@shared/realtime/browser-channel';
import { teamRoom } from '@shared/realtime/team-subscription';

// Who has the team open, from the tabs connected to this instance: the channel's rooms reach other
// instances only by sending to them, never by listing them.
class TeamRoomPresenceService {
    getOnlineUserIds(teamId: string): string[] {
        const ids = browserRealtime.members(teamRoom(teamId))
            .map((connection) => connection.data.user?._id)
            .filter((id): id is string => Boolean(id));

        return [...new Set(ids)];
    }

    isUserOnline(teamId: string, userId: string): boolean {
        return this.getOnlineUserIds(teamId).includes(userId);
    }
}

export default new TeamRoomPresenceService();
