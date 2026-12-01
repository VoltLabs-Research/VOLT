import { gateway } from '@pollium/readable-contracts/gateway';
import type {
    BrowserToolInvocation,
    BrowserToolResult,
    ChatChunkFrame,
    ChatJoined,
    ChatJoinPayload,
    ChatLeavePayload,
    ChatSavedFrame,
    ChatStopPayload,
    ChatTurnPayload
} from '../ai/socket';

// The one channel the web app holds to the server. Every module's gateway shares it, so a tab has a
// single socket, and what one gateway keeps on a connection (the user, the selected team) the others read.
export const BROWSER_CHANNEL = '/api/socket';

export interface SubscribeToTeamMessage{
    teamId: string;
    previousTeamId?: string;
}

export interface TeamScopedMessage{
    teamId: string;
}

// The messages a tab sends; a module's own payloads are typed where it reads them.
export interface BrowserMessages{
    subscribe_to_team: SubscribeToTeamMessage;
    leave_team: TeamScopedMessage;
    'team:heartbeat': TeamScopedMessage;
    'ai-chat:join': ChatJoinPayload;
    'ai-chat:leave': ChatLeavePayload;
    'ai-chat:send': ChatTurnPayload;
    'ai-chat:stop': ChatStopPayload;
    'ai-chat:tool-invoke': BrowserToolResult;
    [type: string]: object;
}

// The frames the server sends; a request's reply comes as the frame of its own type.
export interface BrowserFrames{
    'ai-chat:join': ChatJoined;
    'ai-chat:chunk': ChatChunkFrame;
    'ai-chat:saved': ChatSavedFrame;
    'ai-chat:tool-invoke': BrowserToolInvocation;
    [type: string]: unknown;
}

export const browserGateway = gateway<BrowserFrames, BrowserMessages>(BROWSER_CHANNEL);
