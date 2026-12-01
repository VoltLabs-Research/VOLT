import { describe, expect, test } from 'vitest';
import { request } from '@pollium/readable/testing/request';
import { useVoltApp } from '@tests/app';
import { addMember, createTeam, createUser } from '@tests/fixtures';
import DailyActivity from '@modules/daily-activity/models/DailyActivity';
import { dailyActivityRoutes } from '@volt/contracts/modules/daily-activity/routes';

// The endpoint declares its query, so Readable decodes it to its type before the handler reads it.
describe('daily activity query', () => {
    const ctx = useVoltApp();

    test('decodes a declared query, and refuses a value its type does not hold', async () => {
        const owner = await createUser();
        const member = await createUser('Grace');
        const team = await createTeam(owner.id);
        await addMember(team.id, member.id);
        for (const user of [owner.id, member.id]) {
            await DailyActivity.create({
                team: team.id,
                user,
                date: new Date()
            }).save();
        }

        const own = await request(ctx.app, dailyActivityRoutes.getTeamActivitySummary, {
            as: owner.id,
            params: { teamId: team.id },
            query: {
                range: 7,
                scope: 'self'
            }
        });
        expect(own.status).toBe(200);
        expect(own.data().map((record) => record.user?._id)).toEqual([owner.id]);

        const wrong = await request(ctx.app, dailyActivityRoutes.getTeamActivitySummary, {
            as: owner.id,
            params: { teamId: team.id },
            query: { range: 'a week' }
        });
        expect(wrong.status).toBe(400);
        expect(wrong.json()).toMatchObject({
            error: 'Request::ValidationFailed',
            errors: { range: expect.any(String) }
        });
    });
});
