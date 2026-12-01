import { OnDisconnect, OnMessage, Payload } from '@pollium/readable/gateway/Gateway';
import { Connection } from '@pollium/readable/gateway/Connection';
import realtimeStateService from '@modules/whiteboards/services/WhiteboardRealtimeStateService';
import type { WhiteboardAppState, WhiteboardElement } from '@modules/whiteboards/contracts/whiteboard';
import { BrowserChannel, BrowserGateway, type BrowserConnection } from '@shared/realtime/browser-channel';
import { AuthErrors } from '@volt/contracts/modules/auth/errors';
import { TeamErrors } from '@volt/contracts/modules/team/errors';
import { WhiteboardErrors } from '@volt/contracts/modules/whiteboards/errors';
import logger from '@shared/logger';

interface SubscribePayload{
    whiteboardId: string;
}

interface WhiteboardPatchPayload{
    whiteboardId: string;
    clientId: string;
    baseRevision: number;
    elements: WhiteboardElement[];
    appState: WhiteboardAppState;
    elementOrder?: string[];
}

const USERS_UPDATE = 'whiteboard_users_update';

const roomOf = (whiteboardId: string): string => `whiteboard-${whiteboardId}`;

// A whiteboard's scene lives in this instance's memory while anyone has it open, and is written back
// when its room empties. So everything here stays on this instance: two instances would each merge
// their own copy, and tabs of one whiteboard must reach the same one (sticky routing by whiteboard).
@BrowserChannel()
export default class WhiteboardGateway extends BrowserGateway{
    @OnMessage('subscribe_to_whiteboard')
    async subscribe(@Connection() connection: BrowserConnection, @Payload() { whiteboardId }: SubscribePayload){
        const user = connection.data.user;
        if (!user) throw AuthErrors.Unauthorized();

        const snapshot = await realtimeStateService.getSnapshot(whiteboardId);
        const teamId = await realtimeStateService.getTeamId(whiteboardId);
        if (!snapshot || !teamId) throw WhiteboardErrors.NotFound();
        if (!user.teams.includes(teamId)) throw TeamErrors.MembershipForbidden();

        const previous = connection.data.whiteboardId;
        if (previous && previous !== whiteboardId) {
            this.connections.leave(connection, roomOf(previous));
            this.#sendUsers(previous);
            await this.#releaseIfIdle(previous);
        }

        connection.data.whiteboardId = whiteboardId;
        this.connections.join(connection, roomOf(whiteboardId));
        this.#sendUsers(whiteboardId);

        return { snapshot };
    }

    @OnMessage('unsubscribe_from_whiteboard')
    async unsubscribe(@Connection() connection: BrowserConnection, @Payload() { whiteboardId }: SubscribePayload): Promise<void>{
        this.connections.leave(connection, roomOf(whiteboardId));
        if (connection.data.whiteboardId === whiteboardId) delete connection.data.whiteboardId;

        this.#sendUsers(whiteboardId);
        await this.#releaseIfIdle(whiteboardId);
        logger.debug(`@whiteboard-gateway - user ${connection.data.user?._id} left ${whiteboardId}`);
    }

    @OnMessage('whiteboard_patch')
    async patch(@Connection() connection: BrowserConnection, @Payload() payload: WhiteboardPatchPayload){
        const user = connection.data.user;
        if (!user) throw AuthErrors.Unauthorized();

        const room = roomOf(payload.whiteboardId);
        if (!this.connections.isIn(connection, room)) throw WhiteboardErrors.NotJoined();

        const teamId = await realtimeStateService.getTeamId(payload.whiteboardId);
        if (!teamId) throw WhiteboardErrors.NotFound();
        if (!user.teams.includes(teamId)) throw TeamErrors.MembershipForbidden();

        const previousSnapshot = await realtimeStateService.getSnapshot(payload.whiteboardId);
        const isStalePatch = Boolean(previousSnapshot && payload.baseRevision < previousSnapshot.revision);

        const merged = await realtimeStateService.mergeScene(payload.whiteboardId, payload.elements, payload.appState, user._id, payload.elementOrder);
        if (!merged) throw WhiteboardErrors.NotFound();

        const origin = {
            senderId: user._id,
            clientId: payload.clientId,
            baseRevision: payload.baseRevision
        };
        const delta = merged.changed ? {
            ...merged.delta,
            ...origin
        } : undefined;
        if (delta) this.connections.sendToRoomExcept(room, connection, {
            type: 'whiteboard_apply_delta',
            data: delta
        });

        // A patch made on an older revision gets the whole scene back, so the tab catches up.
        const snapshot = isStalePatch ? await realtimeStateService.getSnapshot(payload.whiteboardId) : null;
        if (!snapshot) return {
            accepted: true,
            revision: merged.revision,
            delta
        };

        return {
            accepted: merged.changed,
            revision: snapshot.revision,
            delta,
            snapshot: {
                ...snapshot,
                ...origin
            }
        };
    }

    @OnDisconnect()
    async disconnected(@Connection() connection: BrowserConnection): Promise<void>{
        const whiteboardId = connection.data.whiteboardId;
        if (!whiteboardId) return;

        this.#sendUsers(whiteboardId);
        await this.#releaseIfIdle(whiteboardId);
    }

    #sendUsers(whiteboardId: string): void{
        const room = roomOf(whiteboardId);
        this.connections.sendToRoom(room, {
            type: USERS_UPDATE,
            data: this.presence(room)
        });
    }

    async #releaseIfIdle(whiteboardId: string): Promise<void>{
        if (this.connections.members(roomOf(whiteboardId)).length === 0) await realtimeStateService.flushAndRelease(whiteboardId);
    }
}
