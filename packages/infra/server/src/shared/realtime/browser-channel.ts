import BaseGateway, { Channel } from '@pollium/readable/gateway/Gateway';
import type { Connection } from '@pollium/readable/gateway/Connection';
import type { RequestOptions } from '@pollium/readable/gateway/Connection';
import { SocketOptionalAuthenticatedRoute } from '@pollium/readable/auth/guards';
import { Middleware, type MiddlewareFn } from '@pollium/readable/http/middleware';
import { AuthenticationType } from '@shared/contracts/types/Principal';
import { AuthErrors } from '@volt/contracts/modules/auth/errors';
import { BROWSER_CHANNEL } from '@volt/contracts/modules/socket/gateway';
import type { PresenceUser } from '@volt/contracts/modules/socket/domain';

// Canvas snapshots and whiteboard scenes are whole documents in one frame.
const MAX_FRAME_BYTES = 64 * 1024 * 1024;
const PING_INTERVAL_MS = 10_000;

// Who the tab is, read once when it connects; `teams` is refreshed by subscribe_to_team.
export interface BrowserUser{
    _id: string;
    firstName?: string;
    lastName?: string;
    email?: string;
    avatar?: string;
    teams: string[];
    role?: string;
}

// What the gateways of the channel keep on a connection. Each module owns its own keys.
export interface BrowserConnectionData{
    user?: BrowserUser;
    currentTeamId?: string;
    teamClusterIds?: string[];
    whiteboardId?: string;
    trajectoryId?: string;
    canvasWorkspace?: {
        lobbyTrajectoryId?: string;
        workspaceTrajectoryId?: string;
        workspaceOwnerId?: string;
        ownedTrajectoryId?: string;
    };
}

export type BrowserConnection = Connection<BrowserConnectionData>;

// A tab without a token is a guest; a token signs in through the same authenticate the HTTP side uses,
// and a bad one closes the socket with 4401 Auth::InvalidToken. A secret key is for scripts: it is
// scoped to one team and role, which no socket handler checks, so it never opens a tab's channel.
const browserSocketGuard: MiddlewareFn = async (req, reply) => {
    await SocketOptionalAuthenticatedRoute(req, reply);
    if (req.principal?.authType === AuthenticationType.SecretKey) throw AuthErrors.InvalidToken();
};

// Every gateway of the browser channel names it with this decorator, so they all agree on its options.
export const BrowserChannel = (): ClassDecorator => Channel(BROWSER_CHANNEL, {
    maxPayload: MAX_FRAME_BYTES,
    compression: true,
    pingIntervalMs: PING_INTERVAL_MS,
    refusal: 'close'
});

export const presenceOf = (connection: BrowserConnection): PresenceUser => {
    const user = connection.data.user;
    return {
        id: user?._id ?? connection.id,
        firstName: user?.firstName,
        lastName: user?.lastName,
        email: user?.email,
        avatar: user?.avatar,
        isAnonymous: !user
    };
};

@Middleware(browserSocketGuard)
export abstract class BrowserGateway extends BaseGateway{
    constructor(){
        super();
        browserRealtime.attach(this);
    }

    get registry(){
        return this.connections;
    }

    // One entry per user: a user with two tabs in a room is there once.
    protected presence(room: string): PresenceUser[]{
        const byId = new Map<string, PresenceUser>();
        for (const member of this.connections.members(room)) {
            const user = presenceOf(member as BrowserConnection);
            if (!byId.has(user.id)) byId.set(user.id, user);
        }
        return [...byId.values()];
    }

    protected async sendPresence(room: string, type: string): Promise<void>{
        await this.toRoom(room, {
            type,
            data: this.presence(room)
        });
    }
}

// The channel as services outside a gateway reach it: the job and cluster events, the AI tool bridge, the
// plugin debugger. Every gateway on the channel shares one registry and one relay, so any of them will do.
class BrowserRealtime{
    #gateway: BrowserGateway | undefined;

    attach(gateway: BrowserGateway): void{
        this.#gateway = gateway;
    }

    // To the room's members on every instance, through the transport.
    async toRoom(room: string, type: string, data: unknown): Promise<void>{
        await this.#gateway?.toRoom(room, {
            type,
            data
        });
    }

    // To this instance's members only: for what every instance hears and sends on its own, a domain event.
    toLocalRoom(room: string, type: string, data: unknown): void{
        this.#gateway?.registry.sendToRoom(room, {
            type,
            data
        });
    }

    // Connection ids are this instance's.
    send(connectionId: string, type: string, data: unknown): boolean{
        return this.#gateway?.registry.sendTo(connectionId, {
            type,
            data
        }) ?? false;
    }

    request<T>(connectionId: string, type: string, data: unknown, options: RequestOptions): Promise<T>{
        const connection = this.#gateway?.registry.connection(connectionId);
        if (!connection) return Promise.reject(new Error(`connection ${connectionId} is not open here`));
        return connection.request<T>(type, data, options);
    }

    members(room: string): BrowserConnection[]{
        return (this.#gateway?.registry.members(room) ?? []) as BrowserConnection[];
    }
}

export const browserRealtime = new BrowserRealtime();
