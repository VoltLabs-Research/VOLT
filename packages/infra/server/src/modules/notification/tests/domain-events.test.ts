import { describe, expect, test } from 'vitest';
import { eventBus } from '@pollium/readable/events/EventBus';
import { useApp } from '@pollium/readable/testing/harness';
import { createApp } from '@/app';
import Notification from '@modules/notification/models/Notification';
import TeamMember from '@modules/team/models/TeamMember';
import { addMember, createTeam, createUser } from '@tests/fixtures';

// The groups in each module's events/ are found by discovery and named after the domain they hear, so
// team/events/UserEvents.ts hears 'user.deleted'.
describe('domain events', () => {
    useApp({ createApp: () => createApp() });

    test('an emitted event reaches the handlers of every module that hears it', async () => {
        const owner = await createUser();
        const member = await createUser('Grace');
        const team = await createTeam(owner.id);
        await addMember(team.id, member.id);
        await Notification.create({
            recipient: member.id,
            title: 'Hello',
            content: 'There',
            link: '/'
        }).save();

        eventBus.emit('user.deleted', { userId: member.id });
        await eventBus.settled();

        expect(await TeamMember.countBy({ user: member.id })).toBe(0);
        expect(await Notification.countBy({ recipient: member.id })).toBe(0);
        expect(await TeamMember.countBy({ user: owner.id })).toBe(1);
    });

    test('a user who signs up is welcomed by the notification module', async () => {
        const user = await createUser();

        eventBus.emit('user.created', {
 id: user.id, firstName: 'ada' 
});
        await eventBus.settled();

        const titles = (await Notification.findBy({ recipient: user.id })).map((notification) => notification.title);
        expect(titles).toContain('Welcome to the platform!');
    });
});
