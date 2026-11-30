import { describe, expect, test, vi } from 'vitest';
import conversationService from '@modules/ai/services/ConversationService';
import chatPresence from '@modules/ai/services/chat/ChatPresence';
import modelResolver from '@modules/ai/services/ModelResolver';
import browserToolBridge from '@modules/ai/services/tools/BrowserToolBridge';
import { scriptedModel, textStep } from '@modules/ai/tests/harness';
import teamService from '@modules/team/services/TeamService';
import { browserRealtime } from '@shared/realtime/browser-channel';
import { AIProvider } from '@volt/contracts/modules/ai/domain';
import { AI_CHAT_EVENTS } from '@volt/contracts/modules/ai/socket';
import type { ChatChunkFrame, ChatJoined, ChatSavedFrame } from '@volt/contracts/modules/ai/socket';
import { collect, member, useBrowserChannel } from '@tests/browser-channel';

const { connect } = useBrowserChannel();

describe('AIChatGateway', () => {
    test('joins an AI conversation and streams its reply to it', async () => {
        const { user, team, token } = await member();
        vi.spyOn(teamService, 'getMyPermissions').mockResolvedValue({ permissions: ['*'] } as Awaited<ReturnType<typeof teamService.getMyPermissions>>);
        vi.spyOn(modelResolver, 'resolve').mockResolvedValue({
            model: scriptedModel([textStep('Hello there.')]),
            provider: AIProvider.OpenAI,
            modelName: 'mock-model-id'
        } as Awaited<ReturnType<typeof modelResolver.resolve>>);
        const conversation = await conversationService.create({
            teamId: team.id,
            userId: user.id
        }, { title: 'Probe' });

        const client = connect(token);
        const chunks = collect<ChatChunkFrame>(client, AI_CHAT_EVENTS.chunk);
        const saved = collect<ChatSavedFrame>(client, AI_CHAT_EVENTS.saved);

        await expect(client.request<ChatJoined>(AI_CHAT_EVENTS.join, { conversationId: conversation.id }))
            .resolves.toEqual({
                conversationId: conversation.id,
                live: false
            });
        await client.request(AI_CHAT_EVENTS.send, {
            conversationId: conversation.id,
            message: {
                id: 'b'.repeat(24),
                text: 'hi'
            }
        });

        await expect.poll(() => saved.length, { timeout: 5_000 }).toBeGreaterThan(0);
        expect(chunks.some(({ chunk }) => chunk.type === 'text-delta' && chunk.delta === 'Hello there.')).toBe(true);
        expect(saved.every((frame) => frame.conversationId === conversation.id)).toBe(true);
    });

    test('asks the tab driving a conversation to run a browser tool, and gives up after the timeout', async () => {
        const { user, team, token } = await member();
        vi.spyOn(teamService, 'getMyPermissions').mockResolvedValue({ permissions: ['*'] } as Awaited<ReturnType<typeof teamService.getMyPermissions>>);
        const conversation = await conversationService.create({
            teamId: team.id,
            userId: user.id
        }, { title: 'Probe' });

        const client = connect(token);
        const asked: unknown[] = [];
        let hang = false;
        client.answer(AI_CHAT_EVENTS.toolInvoke, (invocation) => {
            asked.push(invocation);
            return hang ? new Promise(() => undefined) : {
                ok: true,
                summary: 'Opened the viewer.'
            };
        });
        await client.request(AI_CHAT_EVENTS.join, { conversationId: conversation.id });

        const answer = await browserToolBridge.invoke(
            {
                conversationId: conversation.id,
                teamId: team.id,
                origin: null
            } as Parameters<typeof browserToolBridge.invoke>[0],
            {
                toolCallId: 'call-1',
                toolName: 'open_in_viewer',
                input: { value: 'viewer' }
            }
        );
        expect(answer).toEqual({
            ok: true,
            summary: 'Opened the viewer.'
        });
        expect(asked).toEqual([{
            conversationId: conversation.id,
            teamId: team.id,
            toolCallId: 'call-1',
            toolName: 'open_in_viewer',
            input: { value: 'viewer' }
        }]);

        hang = true;
        const driver = chatPresence.driverOf(conversation.id, null);
        expect(driver).not.toBeNull();
        await expect(browserRealtime.request(driver!, AI_CHAT_EVENTS.toolInvoke, {}, { timeoutMs: 100 })).rejects.toThrow('Gateway::Timeout');
    });
});
