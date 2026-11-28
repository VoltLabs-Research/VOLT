import { get, post, patch, del } from '@pollium/readable-contracts/routing';
import type { PageOf } from '@pollium/readable-contracts/http';
import type { CreateAIConversationInput, UpdateAIConversationInput } from './http';
import type { AIConversation, AIConversationCompacted } from './domain';
import type { AIConversationMessage } from './chat';

export const aiRoutes = {
    listConversations: get<PageOf<AIConversation>>('/api/teams/:teamId/ai-conversations'),
    createConversation: post<CreateAIConversationInput, AIConversation>('/api/teams/:teamId/ai-conversations'),
    getConversation: get<AIConversation>('/api/teams/:teamId/ai-conversations/:conversationId'),
    updateConversation: patch<UpdateAIConversationInput, AIConversation>('/api/teams/:teamId/ai-conversations/:conversationId'),
    deleteConversation: del('/api/teams/:teamId/ai-conversations/:conversationId'),

    // Newest first: the reader cares about the end of a conversation, so offset 0 is the latest window.
    listMessages: get<PageOf<AIConversationMessage>>('/api/teams/:teamId/ai-conversations/:conversationId/messages'),
    compactConversation: post<void, AIConversationCompacted>('/api/teams/:teamId/ai-conversations/:conversationId/compact')
} as const;
