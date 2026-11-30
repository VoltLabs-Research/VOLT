import { describe, expect, test } from 'vitest';
import { useVoltApp } from '@tests/app';

const failureOf = (location: string | undefined): string | null => (
    location ? new URL(location, 'http://app.test').searchParams.get('error') : null
);

// The OAuth routes answer with redirects only; the web app's sign-in page shows the code's copy.
describe('oauth', () => {
    const ctx = useVoltApp();

    test('a provider that is not set up sends the browser back with ProviderUnavailable', async () => {
        const res = await ctx.app.inject({
            method: 'GET',
            url: '/api/auth/microsoft'
        });

        expect(res.statusCode).toBe(302);
        expect(failureOf(res.headers.location)).toBe('OAuth::ProviderUnavailable');
    });

    test('a callback whose state is not the cookie\'s is refused with StateInvalid, and clears the cookie', async () => {
        const res = await ctx.app.inject({
            method: 'GET',
            url: '/api/auth/github/callback?code=c&state=forged',
            headers: { cookie: 'voltOAuthState=the-real-one' }
        });

        expect(res.statusCode).toBe(302);
        expect(failureOf(res.headers.location)).toBe('OAuth::StateInvalid');
        expect(String(res.headers['set-cookie'])).toContain('voltOAuthState=;');
    });

    test('a user who declined at the provider comes back with Denied', async () => {
        const res = await ctx.app.inject({
            method: 'GET',
            url: '/api/auth/github/callback?error=access_denied&state=s',
            headers: { cookie: 'voltOAuthState=s' }
        });

        expect(failureOf(res.headers.location)).toBe('OAuth::Denied');
    });
});
