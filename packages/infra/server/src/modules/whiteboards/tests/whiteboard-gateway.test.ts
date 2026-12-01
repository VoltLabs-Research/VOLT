import { describe, expect, test, vi } from 'vitest';
import { signTestToken } from '@modules/auth/guards/authenticate';
import realtimeStateService from '@modules/whiteboards/services/WhiteboardRealtimeStateService';
import { collect, member, useBrowserChannel } from '@tests/browser-channel';

const { connect } = useBrowserChannel();

describe('WhiteboardGateway', () => {
    test('sends a whiteboard patch to every member of its room but the sender', async () => {
        const { user, team, token } = await member();
        const whiteboardId = 'c'.repeat(24);
        const snapshot = {
            whiteboardId,
            revision: 1,
            elements: [],
            appState: {}
        };
        vi.spyOn(realtimeStateService, 'getSnapshot').mockResolvedValue(snapshot as unknown as Awaited<ReturnType<typeof realtimeStateService.getSnapshot>>);
        vi.spyOn(realtimeStateService, 'getTeamId').mockResolvedValue(team.id);
        vi.spyOn(realtimeStateService, 'flushAndRelease').mockResolvedValue();
        vi.spyOn(realtimeStateService, 'mergeScene').mockResolvedValue({
            changed: true,
            revision: 2,
            delta: {
                whiteboardId,
                revision: 2,
                elements: [],
                appState: { viewBackgroundColor: '#fff' }
            }
        } as Awaited<ReturnType<typeof realtimeStateService.mergeScene>>);

        const sender = connect(token);
        const viewer = connect(await signTestToken(user.id));
        const senderDeltas = collect(sender, 'whiteboard_apply_delta');
        const viewerDeltas = collect<{ revision: number; senderId: string }>(viewer, 'whiteboard_apply_delta');

        await expect(sender.request('whiteboard_patch', {
            whiteboardId,
            clientId: 'x',
            baseRevision: 1,
            elements: [],
            appState: {}
        }))
            .rejects.toThrow('Whiteboard::NotJoined');

        await sender.request('subscribe_to_whiteboard', { whiteboardId });
        await viewer.request('subscribe_to_whiteboard', { whiteboardId });
        await expect(sender.request('whiteboard_patch', {
            whiteboardId,
            clientId: 'x',
            baseRevision: 1,
            elements: [],
            appState: { viewBackgroundColor: '#fff' }
        }))
            .resolves.toMatchObject({
                accepted: true,
                revision: 2
            });

        await expect.poll(() => viewerDeltas.length).toBe(1);
        expect(viewerDeltas[0]).toMatchObject({
            revision: 2,
            senderId: user.id
        });
        expect(senderDeltas).toEqual([]);
    });
});
