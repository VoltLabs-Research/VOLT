import { Route, Status } from '@pollium/readable/http/Controller';
import { Body, Pagination, Param, Query, type Page } from '@pollium/readable/http/params';
import { Middleware } from '@pollium/readable/http/middleware';
import { AuthenticatedController } from '@pollium/readable/auth/guards';
import { CurrentUser } from '@pollium/readable/auth/params';
import { teamScoped } from '@modules/team/guards/team-scoped';
import { Resource } from '@core/constants/resources';
import { ErrorCodes } from '@core/constants/error-codes';
import ApplicationError from '@shared/errors/ApplicationError';
import conversationService, { CONVERSATION_PAGE, MESSAGE_PAGE } from '@modules/ai/services/ConversationService';
import modelResolver from '@modules/ai/services/ModelResolver';
import chatCompactionService from '@modules/ai/services/chat/ChatCompactionService';
import chatStreamService from '@modules/ai/services/chat/ChatStreamService';
import { aiRoutes } from '@volt/contracts/modules/ai/routes';
import type { CreateAIConversationInput, UpdateAIConversationInput } from '@volt/contracts/modules/ai/http';

@Middleware(teamScoped(Resource.AI_CONVERSATION))
export default class AiController extends AuthenticatedController {
    @Route(aiRoutes.listConversations)
    listConversations(
        @Param('teamId') teamId: string,
        @CurrentUser() userId: string,
        @Pagination(CONVERSATION_PAGE) page: Page,
        @Query('includeArchived') includeArchived?: string
    ) {
        return conversationService.list({
            teamId,
            userId,
            includeArchived
        }, page);
    }

    @Route(aiRoutes.createConversation)
    @Status(201)
    createConversation(
        @Param('teamId') teamId: string,
        @CurrentUser() userId: string,
        @Body() input: CreateAIConversationInput
    ) {
        return conversationService.create({
            teamId,
            userId
        }, input);
    }

    @Route(aiRoutes.getConversation)
    getConversation(
        @Param('teamId') teamId: string,
        @Param('conversationId') conversationId: string,
        @CurrentUser() userId: string
    ) {
        return conversationService.owned({
            teamId,
            userId,
            conversationId
        });
    }

    @Route(aiRoutes.updateConversation)
    updateConversation(
        @Param('teamId') teamId: string,
        @Param('conversationId') conversationId: string,
        @CurrentUser() userId: string,
        @Body() input: UpdateAIConversationInput
    ) {
        return conversationService.update({
            teamId,
            userId,
            conversationId
        }, input);
    }

    @Route(aiRoutes.deleteConversation)
    async deleteConversation(
        @Param('teamId') teamId: string,
        @Param('conversationId') conversationId: string,
        @CurrentUser() userId: string
    ) {
        const conversation = await conversationService.owned({
            teamId,
            userId,
            conversationId
        });
        chatStreamService.stop(conversation.id);
        await conversationService.delete({
            teamId,
            userId,
            conversationId
        });
    }

    @Route(aiRoutes.listMessages)
    listMessages(
        @Param('teamId') teamId: string,
        @Param('conversationId') conversationId: string,
        @CurrentUser() userId: string,
        @Pagination(MESSAGE_PAGE) page: Page
    ) {
        return conversationService.messages({
            teamId,
            userId,
            conversationId
        }, page);
    }

    @Route(aiRoutes.compactConversation)
    async compactConversation(
        @Param('teamId') teamId: string,
        @Param('conversationId') conversationId: string,
        @CurrentUser() userId: string
    ) {
        const conversation = await conversationService.owned({
            teamId,
            userId,
            conversationId
        });
        if (chatStreamService.isLive(conversation.id)) {
            throw ApplicationError.conflict(ErrorCodes.AI_TURN_IN_PROGRESS, 'Volt AI is still answering in this conversation');
        }

        const resolved = await modelResolver.resolve(conversation.teamId, conversation.provider ?? undefined, conversation.model ?? undefined);

        return chatCompactionService.compactNow(conversation, resolved.model);
    }
}
