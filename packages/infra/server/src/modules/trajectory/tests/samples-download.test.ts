import { statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { useApp } from '@pollium/readable/testing/harness';
import { request } from '@pollium/readable/testing/request';
import { createApp } from '@/app';
import { STATIC_ROOT } from '@core/config/paths';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import { testTokenFor as signInAs } from '@pollium/readable/auth/authentication';
import { createTeam, createUser } from '@tests/fixtures';

const SAMPLE = 'Shear Deformation.zip';

describe('sample simulations', () => {
    const ctx = useApp({ createApp: () => createApp() });

    test('downloads a sample as an attachment, whole, with its name and type', async () => {
        const owner = await createUser();
        const team = await createTeam(owner.id);

        const res = await ctx.app.inject({
            method: 'GET',
            url: trajectoryRoutes.downloadSamples.path
                .replace(':teamId', team.id)
                .replace(':filename', encodeURIComponent(SAMPLE)),
            headers: { authorization: `Bearer ${await signInAs(owner.id)}` }
        });

        expect(res.statusCode).toBe(200);
        expect(res.headers['content-type']).toBe('application/zip');
        expect(res.headers['content-disposition']).toBe(`attachment; filename="${SAMPLE}"`);
        expect(res.headers['x-content-type-options']).toBe('nosniff');
        expect(res.rawPayload.length).toBe(statSync(path.join(STATIC_ROOT, 'default/simulations', SAMPLE)).size);
    });

    test('lists the samples a team can download', async () => {
        const owner = await createUser();
        const team = await createTeam(owner.id);

        const res = await request(ctx.app, trajectoryRoutes.listSamples, {
            as: owner.id,
            params: { teamId: team.id }
        });

        expect(res.status).toBe(200);
        expect(JSON.stringify(res.json())).toContain(SAMPLE);
    });
});
