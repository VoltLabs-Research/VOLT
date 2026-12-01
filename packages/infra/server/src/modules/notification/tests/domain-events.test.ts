import { describe, expect, test } from 'vitest';
import { eventBus } from '@pollium/readable/events/EventBus';
import { useVoltApp } from '@tests/app';
import Notification from '@modules/notification/models/Notification';
import TeamMember from '@modules/team/models/TeamMember';
import Team from '@modules/team/models/Team';
import teamInvitationService from '@modules/team/services/TeamInvitationService';
import teamService from '@modules/team/services/TeamService';
import { addMember, createTeam, createUser } from '@tests/fixtures';
import { TeamRole } from '@volt/contracts/modules/team/access';

// The groups in each module's events/ are found by discovery and named after the domain they hear, so
// team/events/UserEvents.ts hears 'user.deleted'.
describe('domain events', () => {
    useVoltApp();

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

    test('the advice to create a first team is taken back when the user creates one', async () => {
        const user = await createUser();

        eventBus.emit('user.created', {
            id: user.id,
            firstName: 'ada'
        });
        await eventBus.settled();
        expect((await Notification.findBy({ recipient: user.id })).map((notification) => notification.title)).toContain('Create your first team');

        const team = await createTeam(user.id);
        eventBus.emit('team.created', {
            ownerId: user.id,
            teamId: team.id
        });
        await eventBus.settled();

        const titles = (await Notification.findBy({ recipient: user.id })).map((notification) => notification.title);
        expect(titles).not.toContain('Create your first team');
        expect(titles).toContain('Welcome to the platform!');
    });

    const onboardingTitlesOf = async (userId: string) => {
        await eventBus.settled();
        return (await Notification.findBy({ recipient: userId })).map((notification) => notification.title);
    };

    const signUp = async () => {
        const user = await createUser('Grace');
        eventBus.emit('user.created', {
            id: user.id,
            firstName: 'grace'
        });
        expect(await onboardingTitlesOf(user.id)).toContain('Create your first team');
        return user;
    };

    test('the advice to create a first team is taken back when the user joins one by its code', async () => {
        const owner = await createUser();
        const team = await createTeam(owner.id);
        await Team.update({ id: team.id }, { inviteCode: 'JOIN-ME' });
        const user = await signUp();

        await teamService.joinByCode(user.id, 'join-me');

        expect(await onboardingTitlesOf(user.id)).not.toContain('Create your first team');
    });

    test('the advice to create a first team is taken back when the user accepts an invitation', async () => {
        const owner = await createUser();
        const team = await createTeam(owner.id);
        const user = await signUp();
        const invitation = await teamInvitationService.send(team.id, owner.id, TeamRole.Owner, { email: user.email });

        await teamInvitationService.accept(invitation.id, user.id);

        const titles = await onboardingTitlesOf(user.id);
        expect(titles).not.toContain('Create your first team');
        expect(titles).toContain('Welcome to the platform!');
    });
});
