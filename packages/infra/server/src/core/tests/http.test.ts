import { describe, expect, test } from 'vitest';
import { expectError, request, route } from '@pollium/readable/testing/request';
import { useVoltApp } from '@tests/app';
import { authRoutes } from '@volt/contracts/modules/auth/routes';
import { testTokenFor } from '@pollium/readable/auth/authentication';
import { bearer, createUser } from '@tests/fixtures';

const BOUNDARY = 'volt-test-boundary';

const formWith = (field: string, filename: string, contentType: string, content: Buffer): Buffer => Buffer.concat([
    Buffer.from(`--${BOUNDARY}\r\nContent-Disposition: form-data; name="${field}"; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`),
    content,
    Buffer.from(`\r\n--${BOUNDARY}--\r\n`)
]);

describe('http', () => {
    const ctx = useVoltApp();

    test('answers /healthz outside the envelope, and HEAD with no body', async () => {
        const res = await request(ctx.app, route('GET', '/healthz'));

        expect(res.status).toBe(200);
        expect(res.json()).toEqual({
            status: 'ok',
            clientHost: null
        });

        const head = await ctx.app.inject({
            method: 'HEAD',
            url: '/healthz'
        });
        expect(head.statusCode).toBe(204);
        expect(head.body).toBe('');
    });

    test('carries a trace id on every answer and exposes it to any origin, with credentials', async () => {
        const res = await ctx.app.inject({
            method: 'GET',
            url: '/healthz',
            headers: {
                origin: 'https://lab.example.test',
                'x-trace-id': 'trace-42'
            }
        });

        expect(res.headers['x-trace-id']).toBe('trace-42');
        expect(res.headers['access-control-allow-origin']).toBe('https://lab.example.test');
        expect(res.headers['access-control-allow-credentials']).toBe('true');
        expect(String(res.headers['access-control-expose-headers']).toLowerCase()).toContain('etag');
    });

    test('refuses an avatar that is not an image instead of dropping it', async () => {
        const user = await createUser();

        const res = await ctx.app.inject({
            method: 'PATCH',
            url: authRoutes.updateMyAccount.path,
            headers: {
                ...bearer(await testTokenFor(user.id)),
                'content-type': `multipart/form-data; boundary=${BOUNDARY}`
            },
            payload: formWith('avatar', 'notes.txt', 'text/plain', Buffer.from('not an image'))
        });

        expect(res.statusCode).toBe(400);
        expect(res.json()).toMatchObject({
            error: 'Request::ValidationFailed',
            errors: { avatar: expect.any(String) }
        });
    });

    test('refuses an avatar over its limit', async () => {
        const user = await createUser();

        const res = await ctx.app.inject({
            method: 'PATCH',
            url: authRoutes.updateMyAccount.path,
            headers: {
                ...bearer(await testTokenFor(user.id)),
                'content-type': `multipart/form-data; boundary=${BOUNDARY}`
            },
            payload: formWith('avatar', 'huge.png', 'image/png', Buffer.alloc(5 * 1024 * 1024 + 1))
        });

        expect(res.statusCode).toBe(413);
        expect(res.json()).toEqual({ error: 'Request::FileTooLarge' });
    });

    test('takes a JSON account update on the same route', async () => {
        const user = await createUser();

        const res = await request(ctx.app, authRoutes.updateMyAccount, {
            as: user.id,
            body: { firstName: 'Grace' }
        });

        expect(res.status).toBe(200);
        expect(res.data().firstName).toBe('Grace');
    });

    test('answers an unknown body field and a malformed body as Readable does', async () => {
        expectError(await request(ctx.app, authRoutes.signIn, { body: { email: 'a@example.test' } as never }), 400, 'Request::ValidationFailed');

        const malformed = await ctx.app.inject({
            method: 'POST',
            url: authRoutes.signIn.path,
            headers: { 'content-type': 'application/json' },
            payload: '{'
        });
        expect(malformed.statusCode).toBe(400);
        expect(malformed.json()).toEqual({ error: 'Request::Malformed' });
    });

    test('serves the static files under the routes', async () => {
        const res = await ctx.app.inject({
            method: 'HEAD',
            url: '/default/simulations/Shear%20Deformation.zip'
        });

        expect(res.statusCode).toBe(200);
    });

    test('answers an unknown route as Readable answers any refusal', async () => {
        // A doubled slash is what a client joining its base path badly sends; the static files refuse it.
        for (const url of ['/api/no-such-route', '/no-such-page', '/api//teams/secret-keys/me', '//api/teams']) {
            const res = await ctx.app.inject({
 method: 'GET', url 
});

            expect(res.statusCode).toBe(404);
            expect(res.json()).toEqual({ error: 'Request::NotFound' });
        }
    });
});
