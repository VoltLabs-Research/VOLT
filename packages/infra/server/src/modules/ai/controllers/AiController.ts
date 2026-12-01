import { Route, Status } from '@pollium/readable/http/Controller';
import { Body, Pagination, IdParam, Query, type Page } from '@pollium/readable/http/params';
import { Middleware } from '@pollium/readable/http/middleware';
import { AuthenticatedController } from '@pollium/readable/auth/guards';
import { CurrentUser } from '@pollium/readable/auth/params';
import { teamScoped } from '@modules/team/guards/team-scoped';
import { TeamArea } from '@volt/contracts/modules/team/access';
import conversationService, { CONVERSATION_PAGE, MESSAGE_PAGE } from '@modules/ai/services/ConversationService';
import modelResolver from '@modules/ai/services/ModelResolver';
import chatCompactionService from '@modules/ai/services/chat/ChatCompactionService';
import chatStreamService from '@modules/ai/services/chat/ChatStreamService';
import { aiRoutes } from '@volt/contracts/modules/ai/routes';
import type { CreateAIConversationInput, UpdateAIConversationInput } from '@volt/contracts/modules/ai/http';
import { AIErrors } from '@volt/contracts/modules/ai/errors';

@Middleware(teamScoped(TeamArea.AIConversation))
export default class AiController extends AuthenticatedController {
    @Route(aiRoutes.listConversations)
    listConversations(
        @IdParam('teamId') teamId: string,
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
        @IdParam('teamId') teamId: string,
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
        @IdParam('teamId') teamId: string,
        @IdParam('conversationId') conversationId: string,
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
        @IdParam('teamId') teamId: string,
        @IdParam('conversationId') conversationId: string,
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
        @IdParam('teamId') teamId: string,
        @IdParam('conversationId') conversationId: string,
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
        @IdParam('teamId') teamId: string,
        @IdParam('conversationId') conversationId: string,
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
        @IdParam('teamId') teamId: string,
        @IdParam('conversationId') conversationId: string,
        @CurrentUser() userId: string
    ) {
        const conversation = await conversationService.owned({
            teamId,
            userId,
            conversationId
        });
        if (chatStreamService.isLive(conversation.id)) {
            throw AIErrors.TurnInProgress();
        }

        const resolved = await modelResolver.resolve(conversation.teamId, conversation.provider ?? undefined, conversation.model ?? undefined);

        return chatCompactionService.compactNow(conversation, resolved.model);
    }
}
