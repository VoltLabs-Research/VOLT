import { describe, expect, test } from 'vitest';
import { eventBus } from '@pollium/readable/events/EventBus';
import { browserRealtime } from '@shared/realtime/browser-channel';
import { collect, member, useBrowserChannel } from '@tests/browser-channel';

const { connect, closeOf } = useBrowserChannel();

describe('the browser channel', () => {
    test('lets a guest in, and refuses what needs a user', async () => {
        const guest = connect();

        await expect(guest.request('subscribe_to_team', { teamId: 'a'.repeat(24) })).rejects.toThrow('Auth::Unauthorized');
    });

    test('closes a bad token with 4401 and its code', async () => {
        await expect(closeOf('not-a-token')).resolves.toEqual({
            code: 4401,
            reason: 'Auth::InvalidToken'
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
            teamId: team.id,
            users: [{ _id: user.id }]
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
        const created = collect<{ teamId: string; secretKeyId: string; eventName: string }>(client, 'secret-key.created');
        await client.request('subscribe_to_team', { teamId: team.id });

        eventBus.emit('secret-key.created', {
            secretKeyId: 'k1',
            teamId: team.id,
            name: 'ci',
            userId: 'u1'
        });

        await expect.poll(() => created.length).toBe(1);
        expect(created[0]).toMatchObject({
            teamId: team.id,
            secretKeyId: 'k1',
            eventName: 'secret-key.created'
        });
    });
});
