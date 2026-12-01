import { describe, test } from 'vitest';
import { expectError, request } from '@pollium/readable/testing/request';
import { useVoltApp } from '@tests/app';
import { createTeam, createUser } from '@tests/fixtures';
import { teamRoutes } from '@volt/contracts/modules/team/routes';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import { pluginRoutes } from '@volt/contracts/modules/plugin/routes';

// An id in a path that cannot be one is the request's fault: it never reaches a guard's membership
// check or a service's lookup to come back as their NotFound or Forbidden.
describe('a path id that is not an id', () => {
    const ctx = useVoltApp();

    test('is refused before the team guard looks for a membership', async () => {
        const user = await createUser();

        expectError(await request(ctx.app, teamRoutes.getById, {
            as: user.id,
            params: { teamId: 'zzz' }
        }), 400, 'Request::InvalidId');
    });

    test('is refused before the trajectory guard looks for the trajectory', async () => {
        const owner = await createUser();
        const team = await createTeam(owner.id);

        expectError(await request(ctx.app, trajectoryRoutes.get, {
            as: owner.id,
            params: {
                teamId: team.id,
                trajectoryId: 'zzz'
            }
        }), 400, 'Request::InvalidId');
    });

    test('is refused before the service looks it up', async () => {
        const owner = await createUser();
        const team = await createTeam(owner.id);

        expectError(await request(ctx.app, pluginRoutes.get, {
            as: owner.id,
            params: {
                teamId: team.id,
                pluginId: 'registry'
            }
        }), 400, 'Request::InvalidId');
    });
});
