import { OnDisconnect, OnMessage, Payload } from '@pollium/readable/gateway/Gateway';
import { Connection } from '@pollium/readable/gateway/Connection';
import typia from 'typia';
import conversationService from '@modules/ai/services/ConversationService';
import chatPresence from '@modules/ai/services/chat/ChatPresence';
import chatStreamService, { type PreparedTurn } from '@modules/ai/services/chat/ChatStreamService';
import { TURN_FAILED } from '@modules/ai/services/chat/ChatTurnEngine';
import type { ChatFrame } from '@modules/ai/contracts/chat';
import { BrowserChannel, BrowserGateway, type BrowserConnection } from '@shared/realtime/browser-channel';
import { AI_CHAT_EVENTS, aiConversationRoom } from '@volt/contracts/modules/ai/socket';
import type { ChatChunkFrame, ChatJoined, ChatJoinPayload, ChatLeavePayload, ChatSavedFrame, ChatStopPayload, ChatTurnPayload } from '@volt/contracts/modules/ai/socket';
import logger from '@shared/logger';
import { AuthErrors } from '@volt/contracts/modules/auth/errors';
import { AIErrors } from '@volt/contracts/modules/ai/errors';
import { RbacErrors } from '@volt/contracts/modules/team/errors';
import { TeamAccess, TeamArea, canAccessTeamArea, requiredTeamRole } from '@volt/contracts/modules/team/access';

const isJoinPayload = typia.createIs<ChatJoinPayload>();
const isLeavePayload = typia.createIs<ChatLeavePayload>();
const isStopPayload = typia.createIs<ChatStopPayload>();
const isTurnPayload = typia.createIs<ChatTurnPayload>();

const asksSomething = (payload: ChatTurnPayload): boolean =>
    payload.message !== undefined || (payload.approvals?.length ?? 0) > 0;

const userOf = (connection: BrowserConnection): string => {
    const userId = connection.data.user?._id;
    if (!userId) throw AuthErrors.Unauthorized();
    return userId;
};

// A conversation's turns stream to every tab that joined it; the tab that asked is one of them.
@BrowserChannel()
export default class AIChatGateway extends BrowserGateway{
    @OnMessage(AI_CHAT_EVENTS.join)
    async join(@Connection() connection: BrowserConnection, @Payload() payload: unknown): Promise<ChatJoined>{
        const userId = userOf(connection);
        if (!isJoinPayload(payload)) throw AIErrors.TurnMalformed();

        const conversation = await conversationService.ownedBy(userId, payload.conversationId);
        const role = await chatStreamService.roleOf(conversation);
        if (!canAccessTeamArea(role, TeamArea.AIConversation, TeamAccess.Read)) {
            throw RbacErrors.InsufficientPermissions(requiredTeamRole(TeamArea.AIConversation, TeamAccess.Read));
        }

        this.connections.join(connection, aiConversationRoom(conversation.id));
        chatPresence.join(connection.id, conversation.id);

        // What a turn still running has streamed so far, before the reply, so the tab draws it first.
        for (const chunk of chatStreamService.replay(conversation.id)) {
            connection.send(AI_CHAT_EVENTS.chunk, {
                conversationId: conversation.id,
                chunk
            } satisfies ChatChunkFrame);
        }

        return {
            conversationId: conversation.id,
            live: chatStreamService.isLive(conversation.id)
        };
    }

    @OnMessage(AI_CHAT_EVENTS.leave)
    leave(@Connection() connection: BrowserConnection, @Payload() payload: unknown): void{
        if (!isLeavePayload(payload)) throw AIErrors.TurnMalformed();

        chatPresence.leave(connection.id, payload.conversationId);
        this.connections.leave(connection, aiConversationRoom(payload.conversationId));
    }

    @OnMessage(AI_CHAT_EVENTS.send)
    async send(@Connection() connection: BrowserConnection, @Payload() payload: unknown): Promise<void>{
        const userId = userOf(connection);
        if (!isTurnPayload(payload) || !asksSomething(payload)) throw AIErrors.TurnMalformed();
        if (!chatPresence.isJoined(connection.id, payload.conversationId)) throw AIErrors.ConversationNotJoined();

        const prepared = await chatStreamService.prepare(userId, payload, connection.id);
        void this.#run(prepared, payload);
    }

    @OnMessage(AI_CHAT_EVENTS.stop)
    stop(@Connection() connection: BrowserConnection, @Payload() payload: unknown): void{
        if (!isStopPayload(payload)) throw AIErrors.TurnMalformed();
        if (!chatPresence.isJoined(connection.id, payload.conversationId)) throw AIErrors.ConversationNotJoined();

        chatStreamService.stop(payload.conversationId);
    }

    @OnDisconnect()
    disconnected(@Connection() connection: BrowserConnection): void{
        chatPresence.drop(connection.id);
    }

    async #run(prepared: PreparedTurn, payload: ChatTurnPayload): Promise<void>{
        const conversationId = prepared.conversation.id;

        try {
            for await (const frame of chatStreamService.respond(prepared, payload)) await this.#broadcast(conversationId, frame);
        } catch (error: unknown) {
            logger.error(`@ai-chat-gateway: turn of conversation ${conversationId} broke: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
            await this.#broadcast(conversationId, {
                type: 'chunk',
                chunk: {
                    type: 'error',
                    errorText: TURN_FAILED
                }
            });
            await this.#broadcast(conversationId, {
                type: 'chunk',
                chunk: { type: 'finish' }
            });
        }
    }

    async #broadcast(conversationId: string, frame: ChatFrame): Promise<void>{
        const room = aiConversationRoom(conversationId);

        if (frame.type === 'chunk') {
            await this.toRoom(room, {
                type: AI_CHAT_EVENTS.chunk,
                data: {
                    conversationId,
                    chunk: frame.chunk
                } satisfies ChatChunkFrame
            });
            return;
        }

        await this.toRoom(room, {
            type: AI_CHAT_EVENTS.saved,
            data: {
                conversationId,
                message: frame.message
            } satisfies ChatSavedFrame
        });
    }
}
