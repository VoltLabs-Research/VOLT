import { describe, expect, test } from 'vitest';
import { useVoltApp } from '@tests/app';
import TeamRole from '@modules/team/models/TeamRole';
import { createTeam, createUser } from '@tests/fixtures';

// Only with VOLT_TEST_DATABASE_URL: SQLite has no time zones. The process runs as a host whose clock
// is not UTC, which is where the dates moved.
const url = process.env.VOLT_TEST_DATABASE_URL;

describe.skipIf(!url)('timestamps on Postgres, off UTC', () => {
    process.env.TZ = 'America/Santiago';
    useVoltApp();

    test('a date Postgres filled in and one VOLT wrote both read back as the moment they were written', async () => {
        const before = Date.now();
        const owner = await createUser();
        const team = await createTeam(owner.id);
        const role = await TeamRole.findOneByOrFail({
            team: team.id,
            name: 'Member'
        });

        await TeamRole.update({ id: role.id }, { updatedAt: new Date(before) });
        const read = await TeamRole.findOneByOrFail({ id: role.id });

        expect(Math.abs(read.createdAt.getTime() - before)).toBeLessThan(60_000);
        expect(read.updatedAt.getTime()).toBe(before);
    });
});
