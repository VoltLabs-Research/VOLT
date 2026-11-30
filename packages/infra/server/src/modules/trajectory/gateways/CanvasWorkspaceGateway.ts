import { OnDisconnect, OnMessage, Payload } from '@pollium/readable/gateway/Gateway';
import { Connection } from '@pollium/readable/gateway/Connection';
import Trajectory from '@modules/trajectory/models/Trajectory';
import canvasWorkspaceRealtimeStateService from '@modules/trajectory/services/canvas/CanvasWorkspaceRealtimeStateService';
import { BrowserChannel, BrowserGateway, type BrowserConnection, type BrowserUser } from '@shared/realtime/browser-channel';
import { AuthErrors } from '@volt/contracts/modules/auth/errors';
import { TeamErrors } from '@volt/contracts/modules/team/errors';
import logger from '@shared/logger';

interface TrajectoryRoomPayload{
    trajectoryId: string;
}

interface WorkspaceRoomPayload extends TrajectoryRoomPayload{
    ownerId: string;
}

interface WorkspacePatchPayload extends WorkspaceRoomPayload{
    patch?: Record<string, unknown>;
}

interface WorkspaceSnapshotPayload extends WorkspaceRoomPayload{
    state?: Record<string, unknown>;
}

interface WorkspaceCursorPayload extends WorkspaceRoomPayload{
    x: number;
    y: number;
}

interface WorkspaceModelDragPayload extends WorkspaceCursorPayload{
    z: number;
}

const lobbyRoom = (trajectoryId: string): string => `trajectory-canvas-lobby:${trajectoryId}`;
const workspaceRoom = (trajectoryId: string, ownerId: string): string => `trajectory-canvas-workspace:${trajectoryId}:${ownerId}`;

const LOBBY_UPDATE = 'canvas.lobby.update';
const VIEWERS = 'canvas.workspace.viewers';
const SYNC_STATE = 'canvas.workspace.sync_state';

const contextOf = (connection: BrowserConnection) => {
    connection.data.canvasWorkspace ??= {};
    return connection.data.canvasWorkspace;
};

const userOf = (connection: BrowserConnection): BrowserUser => {
    const user = connection.data.user;
    if (!user) throw AuthErrors.Unauthorized();
    return user;
};

// Each user's canvas of a trajectory is a workspace others may watch: the owner publishes its state and
// patches, viewers get them, everyone in it sees the others' cursors. The lobby is who has the trajectory open.
@BrowserChannel()
export default class CanvasWorkspaceGateway extends BrowserGateway{
    @OnMessage('canvas.lobby.join')
    async joinLobby(@Connection() connection: BrowserConnection, @Payload() { trajectoryId }: TrajectoryRoomPayload): Promise<void>{
        const user = await this.#member(connection, trajectoryId);
        const context = contextOf(connection);
        const next = lobbyRoom(trajectoryId);
        const previous = context.lobbyTrajectoryId ? lobbyRoom(context.lobbyTrajectoryId) : undefined;

        if (previous && previous !== next) {
            this.connections.leave(connection, previous);
            await this.sendPresence(previous, LOBBY_UPDATE);
        }

        this.connections.join(connection, next);
        context.lobbyTrajectoryId = trajectoryId;

        // The user's own workspace of the trajectory, where its viewers will be.
        if (context.ownedTrajectoryId !== trajectoryId) {
            context.ownedTrajectoryId = trajectoryId;
            this.connections.join(connection, workspaceRoom(trajectoryId, user._id));
        }

        await this.sendPresence(next, LOBBY_UPDATE);
    }

    @OnMessage('canvas.lobby.leave')
    async leaveLobby(@Connection() connection: BrowserConnection, @Payload() { trajectoryId }: TrajectoryRoomPayload): Promise<void>{
        const context = contextOf(connection);
        const lobby = lobbyRoom(trajectoryId);
        this.connections.leave(connection, lobby);
        if (context.lobbyTrajectoryId === trajectoryId) context.lobbyTrajectoryId = undefined;

        await this.sendPresence(lobby, LOBBY_UPDATE);
    }

    @OnMessage('canvas.workspace.visit')
    async visit(@Connection() connection: BrowserConnection, @Payload() { trajectoryId, ownerId }: WorkspaceRoomPayload): Promise<void>{
        const user = await this.#member(connection, trajectoryId);
        const context = contextOf(connection);
        const previous = context.workspaceTrajectoryId && context.workspaceOwnerId
            ? workspaceRoom(context.workspaceTrajectoryId, context.workspaceOwnerId)
            : undefined;
        const next = workspaceRoom(trajectoryId, ownerId);

        if (previous && previous !== next && context.workspaceOwnerId !== user._id) {
            this.connections.leave(connection, previous);
            await this.sendPresence(previous, VIEWERS);
        }

        this.connections.join(connection, next);
        context.workspaceTrajectoryId = trajectoryId;
        context.workspaceOwnerId = ownerId;

        const snapshot = await canvasWorkspaceRealtimeStateService.getSnapshot(trajectoryId, ownerId);
        if (snapshot) {
            connection.send(SYNC_STATE, snapshot);
        } else if (ownerId !== user._id) {
            connection.send(SYNC_STATE, {
                trajectoryId,
                ownerId,
                revision: 0,
                state: {},
                updatedAt: Date.now()
            });
        }

        await this.sendPresence(next, VIEWERS);
    }

    @OnMessage('canvas.workspace.leave')
    async leaveWorkspace(@Connection() connection: BrowserConnection, @Payload() { trajectoryId, ownerId }: WorkspaceRoomPayload): Promise<void>{
        const user = userOf(connection);
        const context = contextOf(connection);
        const room = workspaceRoom(trajectoryId, ownerId);

        if (ownerId !== user._id) this.connections.leave(connection, room);
        if (context.workspaceTrajectoryId === trajectoryId && context.workspaceOwnerId === ownerId) {
            context.workspaceTrajectoryId = undefined;
            context.workspaceOwnerId = undefined;
        }

        await this.sendPresence(room, VIEWERS);
    }

    @OnMessage('canvas.workspace.publish_snapshot')
    async publishSnapshot(@Connection() connection: BrowserConnection, @Payload() payload: WorkspaceSnapshotPayload): Promise<void>{
        const room = this.#ownedRoom(connection, payload);
        if (!room) return;

        const snapshot = await canvasWorkspaceRealtimeStateService.replaceSnapshot(payload.trajectoryId, payload.ownerId, payload.state ?? {});
        await this.toRoom(room, {
            type: SYNC_STATE,
            data: snapshot
        }, { except: connection });
    }

    @OnMessage('canvas.workspace.patch')
    async patch(@Connection() connection: BrowserConnection, @Payload() payload: WorkspacePatchPayload): Promise<void>{
        const room = this.#ownedRoom(connection, payload);
        if (!room) return;

        const result = await canvasWorkspaceRealtimeStateService.applyPatch(payload.trajectoryId, payload.ownerId, payload.patch ?? {});
        if (Object.keys(result.delta).length === 0) return;

        await this.toRoom(room, {
            type: 'canvas.workspace.apply_patch',
            data: {
                trajectoryId: payload.trajectoryId,
                ownerId: payload.ownerId,
                revision: result.revision,
                patch: result.delta,
                senderId: payload.ownerId
            }
        }, { except: connection });
    }

    @OnMessage('canvas.workspace.cursor')
    async cursor(@Connection() connection: BrowserConnection, @Payload() payload: WorkspaceCursorPayload): Promise<void>{
        const user = connection.data.user;
        const room = workspaceRoom(payload.trajectoryId, payload.ownerId);
        if (!user || !this.connections.isIn(connection, room)) return;

        await this.toRoom(room, {
            type: 'canvas.workspace.cursor',
            data: {
                trajectoryId: payload.trajectoryId,
                ownerId: payload.ownerId,
                userId: user._id,
                firstName: user.firstName,
                lastName: user.lastName,
                avatar: user.avatar,
                x: payload.x,
                y: payload.y
            }
        }, { except: connection });
    }

    @OnMessage('canvas.workspace.model_drag')
    async modelDrag(@Connection() connection: BrowserConnection, @Payload() payload: WorkspaceModelDragPayload): Promise<void>{
        const room = this.#ownedRoom(connection, payload);
        if (!room) return;

        await this.toRoom(room, {
            type: 'canvas.workspace.model_drag',
            data: {
                trajectoryId: payload.trajectoryId,
                ownerId: payload.ownerId,
                x: payload.x,
                y: payload.y,
                z: payload.z
            }
        }, { except: connection });
    }

    @OnDisconnect()
    async disconnected(@Connection() connection: BrowserConnection): Promise<void>{
        const user = connection.data.user;
        const context = connection.data.canvasWorkspace;
        if (!user || !context) return;

        if (context.workspaceTrajectoryId && context.workspaceOwnerId && context.workspaceOwnerId !== user._id) {
            await this.sendPresence(workspaceRoom(context.workspaceTrajectoryId, context.workspaceOwnerId), VIEWERS);
        }
        if (context.lobbyTrajectoryId) await this.sendPresence(lobbyRoom(context.lobbyTrajectoryId), LOBBY_UPDATE);

        const owned = context.ownedTrajectoryId;
        if (!owned) return;
        context.ownedTrajectoryId = undefined;

        await this.toRoom(workspaceRoom(owned, user._id), {
            type: 'canvas.workspace.closed',
            data: {
                trajectoryId: owned,
                ownerId: user._id
            }
        });
        try {
            await canvasWorkspaceRealtimeStateService.release(owned, user._id);
        } catch (error) {
            logger.warn(`@canvas-workspace - failed to release state: ${error}`);
        }
    }

    // Only a member of the trajectory's team opens its canvas or watches someone's.
    async #member(connection: BrowserConnection, trajectoryId: string): Promise<BrowserUser>{
        const user = userOf(connection);
        const trajectory = await Trajectory.findOne({
            where: { id: trajectoryId },
            select: {
                id: true,
                team: true
            }
        });
        if (!trajectory || !user.teams.includes(trajectory.team)) throw TeamErrors.MembershipForbidden();
        return user;
    }

    // What only the workspace's owner sends. It reaches only the viewers the membership check let in.
    #ownedRoom(connection: BrowserConnection, { trajectoryId, ownerId }: WorkspaceRoomPayload): string | null{
        const user = connection.data.user;
        if (!user || ownerId !== user._id) return null;
        return workspaceRoom(trajectoryId, ownerId);
    }
}
