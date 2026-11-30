import { afterEach, beforeAll } from 'vitest';
import { GatewayClient } from '@pollium/readable/gateway/client';
import { signTestToken } from '@modules/auth/guards/authenticate';
import { BROWSER_CHANNEL } from '@volt/contracts/modules/socket/gateway';
import { useVoltApp } from '@tests/app';
import { createTeam, createUser } from '@tests/fixtures';

// The suite's app listening on a port, and real clients of its browser channel, closed after each test.
export const useBrowserChannel = () => {
    const ctx = useVoltApp();
    let url = '';
    const clients: GatewayClient[] = [];

    beforeAll(async () => {
        const address = await ctx.app.listen({
            port: 0,
            host: '127.0.0.1'
        });
        url = `${address.replace(/^http/, 'ws')}${BROWSER_CHANNEL}`;
    });

    afterEach(() => {
        clients.splice(0).forEach((client) => client.close());
    });

    const connect = (token?: string): GatewayClient => {
        const client = new GatewayClient(url, { token });
        clients.push(client);
        return client;
    };

    // What a plain socket is closed with, the way the browser sees it.
    const closeOf = (protocols?: string): Promise<{ code: number; reason: string }> => new Promise((resolve) => {
        const socket = new WebSocket(url, protocols);
        socket.onclose = (event) => resolve({
            code: event.code,
            reason: event.reason
        });
    });

    return {
        ctx,
        connect,
        closeOf
    };
};

// The frames of one type a client got, as they arrive.
export const collect = <T>(client: GatewayClient, type: string): T[] => {
    const frames: T[] = [];
    client.on(type, (data) => frames.push(data as T));
    return frames;
};

// A user with a team of their own, and a token with a session behind it.
export const member = async () => {
    const user = await createUser();
    const team = await createTeam(user.id);
    return {
        user,
        team,
        token: await signTestToken(user.id)
    };
};
