import { expect, test } from 'vitest';
import { createTestApp } from '@pollium/readable/testing/harness';
import { createApp } from '@/app';
import { BROWSER_CHANNEL } from '@volt/contracts/modules/socket/gateway';

// Its own file: stopping the app is what is tested, and the other suites share theirs.
test('closes every tab with 1001 when the server stops', async () => {
    const testApp = await createTestApp({
        createApp: () => createApp(),
        schema: process.env.DATABASE_SCHEMA
    });
    const address = await testApp.app.listen({
        port: 0,
        host: '127.0.0.1'
    });

    const socket = new WebSocket(`${address.replace(/^http/, 'ws')}${BROWSER_CHANNEL}`);
    await new Promise((resolve) => { socket.onopen = resolve; });
    const closed = new Promise<number>((resolve) => { socket.onclose = (event) => resolve(event.code); });

    await testApp.close();

    await expect(closed).resolves.toBe(1001);
});
