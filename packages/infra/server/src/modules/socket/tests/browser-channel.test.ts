import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { GatewayClient } from '@pollium/readable/gateway/client';
import { eventBus } from '@pollium/readable/events/EventBus';
import { signTestToken } from '@modules/auth/guards/authenticate';
import conversationService from '@modules/ai/services/ConversationService';
import chatPresence from '@modules/ai/services/chat/ChatPresence';
import modelResolver from '@modules/ai/services/ModelResolver';
import browserToolBridge from '@modules/ai/services/tools/BrowserToolBridge';
import { browserRealtime } from '@modules/socket/services/browser-channel';
import teamService from '@modules/team/services/TeamService';
import realtimeStateService from '@modules/whiteboards/services/WhiteboardRealtimeStateService';
import { AIProvider } from '@volt/contracts/modules/ai/domain';
import { AI_CHAT_EVENTS } from '@volt/contracts/modules/ai/socket';
import type { ChatChunkFrame, ChatJoined, ChatSavedFrame } from '@volt/contracts/modules/ai/socket';
import { BROWSER_CHANNEL } from '@volt/contracts/modules/socket/gateway';
import { scriptedModel, textStep } from '@modules/ai/tests/harness';
import { useVoltApp } from '@tests/app';
import { createTeam, createUser } from '@tests/fixtures';

const ctx = useVoltApp();
let url = '';
const clients: GatewayClient[] = [];

beforeAll(async () => {
    const address = await ctx.app.listen({
 port: 0, host: '127.0.0.1' 
});
    url = `${address.replace(/^http/, 'ws')}${BROWSER_CHANNEL}`;
});

afterEach(() => {
    clients.splice(0).forEach((client) => client.close());
});

const connect = (token?: string): GatewayClient => {
    const client = new GatewayClient(url, { token });
    clients.push(client);
    return client;
};

// The frames of one type a client got, as they arrive.
const collect = <T>(client: GatewayClient, type: string): T[] => {
    const frames: T[] = [];
    client.on(type, (data) => frames.push(data as T));
    return frames;
};

// What a plain socket is closed with, the way the browser sees it.
const closeOf = (protocols?: string): Promise<{ code: number; reason: string }> => new Promise((resolve) => {
    const socket = new WebSocket(url, protocols);
    socket.onclose = (event) => resolve({
 code: event.code, reason: event.reason 
});
});

const member = async () => {
    const user = await createUser();
    const team = await createTeam(user.id);
    return {
 user, team, token: await signTestToken(user.id) 
};
};

describe('the browser channel', () => {
    test('lets a guest in, and refuses what needs a user', async () => {
        const guest = connect();

        await expect(guest.request('subscribe_to_team', { teamId: 'a'.repeat(24) })).rejects.toThrow('Auth::Unauthorized');
    });

    test('closes a bad token with 4401 and its code', async () => {
        await expect(closeOf('not-a-token')).resolves.toEqual({
 code: 4401, reason: 'Auth::InvalidToken' 
});
    });

    test('subscribes a member to the team, with its presence and jobs', async () => {
        const { user, team, token } = await member();
        const client = connect(token);
        const lists = collect<{ teamId: string; users: Array<{ _id: string }> }>(client, 'user:list');
        const jobs = collect<{ groups: unknown[] }>(client, 'team.jobs.initial');

        await expect(client.request('subscribe_to_team', { teamId: team.id })).resolves.toBeNull();

        await expect.poll(() => lists.length).toBe(1);
        expect(lists[0]).toEqual({
 teamId: team.id, users: [{ _id: user.id }] 
});
        await expect.poll(() => jobs.length).toBe(1);
        expect(browserRealtime.members(`team:${team.id}`).map((connection) => connection.data.user?._id)).toEqual([user.id]);
    });

    test('refuses a team the user is not a member of', async () => {
        const { token } = await member();
        const other = await member();
        const client = connect(token);

        await expect(client.request('subscribe_to_team', { teamId: other.team.id })).rejects.toThrow('Team::MembershipForbidden');
    });

    test('hands a team domain event to the tabs that selected the team', async () => {
        const { team, token } = await member();
        const client = connect(token);
        const created = collect<{ teamId: string; roleId: string; eventName: string }>(client, 'team-role.created');
        await client.request('subscribe_to_team', { teamId: team.id });

        eventBus.emit('team-role.created', {
 teamId: team.id, roleId: 'r1' 
} as unknown as EventMap['team-role.created']);

        await expect.poll(() => created.length).toBe(1);
        expect(created[0]).toMatchObject({
 teamId: team.id, roleId: 'r1', eventName: 'team-role.created' 
});
    });

    test('joins an AI conversation and streams its reply to it', async () => {
        const { user, team, token } = await member();
        vi.spyOn(teamService, 'getMyPermissions').mockResolvedValue({ permissions: ['*'] } as Awaited<ReturnType<typeof teamService.getMyPermissions>>);
        vi.spyOn(modelResolver, 'resolve').mockResolvedValue({
            model: scriptedModel([textStep('Hello there.')]),
            provider: AIProvider.OpenAI,
            modelName: 'mock-model-id'
        } as Awaited<ReturnType<typeof modelResolver.resolve>>);
        const conversation = await conversationService.create({
 teamId: team.id, userId: user.id 
}, { title: 'Probe' });

        const client = connect(token);
        const chunks = collect<ChatChunkFrame>(client, AI_CHAT_EVENTS.chunk);
        const saved = collect<ChatSavedFrame>(client, AI_CHAT_EVENTS.saved);

        await expect(client.request<ChatJoined>(AI_CHAT_EVENTS.join, { conversationId: conversation.id }))
            .resolves.toEqual({
 conversationId: conversation.id, live: false 
});
        await client.request(AI_CHAT_EVENTS.send, {
            conversationId: conversation.id,
            message: {
 id: 'b'.repeat(24), text: 'hi' 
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
 teamId: team.id, userId: user.id 
}, { title: 'Probe' });

        const client = connect(token);
        const asked: unknown[] = [];
        let hang = false;
        client.answer(AI_CHAT_EVENTS.toolInvoke, (invocation) => {
            asked.push(invocation);
            return hang ? new Promise(() => undefined) : {
 ok: true, summary: 'Opened the viewer.' 
};
        });
        await client.request(AI_CHAT_EVENTS.join, { conversationId: conversation.id });

        const answer = await browserToolBridge.invoke(
            {
 conversationId: conversation.id, teamId: team.id, origin: null 
} as Parameters<typeof browserToolBridge.invoke>[0],
            {
 toolCallId: 'call-1', toolName: 'open_in_viewer', input: { value: 'viewer' } 
}
        );
        expect(answer).toEqual({
 ok: true, summary: 'Opened the viewer.' 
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

    test('sends a whiteboard patch to every member of its room but the sender', async () => {
        const { user, team, token } = await member();
        const whiteboardId = 'c'.repeat(24);
        const snapshot = {
 whiteboardId, revision: 1, elements: [], appState: {} 
};
        vi.spyOn(realtimeStateService, 'getSnapshot').mockResolvedValue(snapshot as unknown as Awaited<ReturnType<typeof realtimeStateService.getSnapshot>>);
        vi.spyOn(realtimeStateService, 'getTeamId').mockResolvedValue(team.id);
        vi.spyOn(realtimeStateService, 'flushAndRelease').mockResolvedValue();
        vi.spyOn(realtimeStateService, 'mergeScene').mockResolvedValue({
            changed: true,
            revision: 2,
            delta: {
 whiteboardId, revision: 2, elements: [], appState: { viewBackgroundColor: '#fff' } 
}
        } as Awaited<ReturnType<typeof realtimeStateService.mergeScene>>);

        const sender = connect(token);
        const viewer = connect(await signTestToken(user.id));
        const senderDeltas = collect(sender, 'whiteboard_apply_delta');
        const viewerDeltas = collect<{ revision: number; senderId: string }>(viewer, 'whiteboard_apply_delta');

        await expect(sender.request('whiteboard_patch', {
 whiteboardId, clientId: 'x', baseRevision: 1, elements: [], appState: {} 
}))
            .rejects.toThrow('Whiteboard::NotJoined');

        await sender.request('subscribe_to_whiteboard', { whiteboardId });
        await viewer.request('subscribe_to_whiteboard', { whiteboardId });
        await expect(sender.request('whiteboard_patch', {
 whiteboardId, clientId: 'x', baseRevision: 1, elements: [], appState: { viewBackgroundColor: '#fff' } 
}))
            .resolves.toMatchObject({
 accepted: true, revision: 2 
});

        await expect.poll(() => viewerDeltas.length).toBe(1);
        expect(viewerDeltas[0]).toMatchObject({
 revision: 2, senderId: user.id 
});
        expect(senderDeltas).toEqual([]);
    });
});
