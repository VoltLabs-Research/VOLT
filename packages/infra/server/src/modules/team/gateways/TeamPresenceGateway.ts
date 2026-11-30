import { eventBus } from '@pollium/readable/events/EventBus';
import { OnDisconnect, OnMessage, Payload } from '@pollium/readable/gateway/Gateway';
import { Connection } from '@pollium/readable/gateway/Connection';
import User from '@modules/auth/models/User';
import { BrowserChannel, BrowserGateway, browserRealtime, type BrowserConnection } from '@shared/realtime/browser-channel';
import { teamRoom, teamSubscriptions, type TeamSubscription } from '@shared/realtime/team-subscription';
import teamPresenceService, { type DetachedTeamPresenceSession } from '@modules/team/services/team-member/TeamPresenceService';
import teamRoomPresenceService from '@modules/team/services/team-member/TeamRoomPresenceService';
import type { TeamScopedMessage } from '@volt/contracts/modules/socket/gateway';
import logger from '@shared/logger';

const recordActivity = (teamId: string, userId: string, minutes: number): void => {
    if (minutes > 0) eventBus.emit('user-activity.recorded', {
        teamId,
        userId,
        minutes
    });
};

// Online and offline go to the team's room on every instance. Whether a user is still online is read
// from this instance's tabs only, so a user with tabs on two instances is reported offline when the
// tabs of one of them close; the next heartbeat or subscription of the other puts them back.
const finalize = async (connection: BrowserConnection, session: DetachedTeamPresenceSession): Promise<void> => {
    if (session.userWentOffline && !teamRoomPresenceService.isUserOnline(session.teamId, session.userId)) {
        await browserRealtime.toRoom(teamRoom(session.teamId), 'user:offline', {
            teamId: session.teamId,
            userId: session.userId
        });
        if (session.userWentOfflineCompletely) await User.update({ id: session.userId }, { lastSeenAt: session.endedAt });
    }

    logger.debug(`@team-presence - user ${session.userId} left team ${session.teamId} connectionId=${connection.id}`);
    recordActivity(session.teamId, session.userId, session.minutesToPersist);
};

const attach = async ({ connection, teamId }: TeamSubscription): Promise<void> => {
    const userId = connection.data.user?._id;
    if (!userId) return;

    const attached = teamPresenceService.attachConnection(connection.id, teamId, userId);
    if (attached.detachedSession) await finalize(connection, attached.detachedSession);
    if (attached.userBecameOnline) await browserRealtime.toRoom(teamRoom(teamId), 'user:online', {
        teamId,
        userId
    });

    connection.send('user:list', {
        teamId,
        users: teamRoomPresenceService.getOnlineUserIds(teamId).map((_id) => ({ _id }))
    });
};

teamSubscriptions.on(attach);

// Who of a team is online, and for how long, which daily activity records.
@BrowserChannel()
export default class TeamPresenceGateway extends BrowserGateway{
    @OnMessage('team:heartbeat')
    heartbeat(@Connection() connection: BrowserConnection, @Payload() { teamId }: TeamScopedMessage): void{
        const heartbeat = teamPresenceService.registerHeartbeat(connection.id, teamId);
        if (heartbeat) recordActivity(heartbeat.teamId, heartbeat.userId, heartbeat.minutesToPersist);
    }

    @OnMessage('leave_team')
    async leaveTeam(@Connection() connection: BrowserConnection, @Payload() { teamId }: TeamScopedMessage): Promise<void>{
        this.connections.leave(connection, teamRoom(teamId));
        if (connection.data.currentTeamId === teamId) delete connection.data.currentTeamId;

        const session = teamPresenceService.detachConnection(connection.id);
        if (session) {
            this.connections.leave(connection, teamRoom(session.teamId));
            await finalize(connection, session);
        }
    }

    @OnDisconnect()
    async disconnected(@Connection() connection: BrowserConnection): Promise<void>{
        const session = teamPresenceService.detachConnection(connection.id);
        if (session) await finalize(connection, session);
    }
}
