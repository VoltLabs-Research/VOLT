import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import FetchHttpClient from '../src/core/FetchHttpClient';
import ApiError from '../src/errors/ApiError';

// Answers the way a Readable server does: { data }, { data, meta } or { error, errors? }.
const answers: Record<string, { status: number; body?: unknown }> = {
    '/api/item': { status: 200, body: { data: { _id: 'a' } } },
    '/api/rows': { status: 200, body: { data: [{ _id: 'a' }], meta: { total: 1, limit: 10, offset: 0 } } },
    '/api/empty': { status: 204 },
    '/api/missing': { status: 404, body: { error: 'Trajectory::NotFound:t-1' } },
    '/api/invalid': { status: 400, body: { error: 'Request::ValidationFailed', errors: { name: 'too short' } } },
    '/api/denied': { status: 403, body: { error: 'Team::Forbidden' } },
    '/api/bare': { status: 502 }
};

let server: Server;
let baseUrl: string;

before(async () => {
    server = createServer((req, res) => {
        const answer = answers[new URL(req.url ?? '/', 'http://x').pathname] ?? { status: 404, body: { error: 'Request::NotFound' } };
        const body = answer.body === undefined ? '' : JSON.stringify(answer.body);
        res.writeHead(answer.status, body ? { 'Content-Type': 'application/json' } : {});
        res.end(body);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});

after(() => new Promise<void>((resolve) => server.close(() => resolve())));

const refusal = async (path: string): Promise<ApiError> => {
    try {
        await new FetchHttpClient({ baseUrl }).request({ method: 'GET', url: path });
    } catch (error) {
        assert.ok(error instanceof ApiError);
        return error;
    }
    throw new Error(`${path} was not refused`);
};

describe('FetchHttpClient against a Readable server', () => {
    it('answers the decoded body', async () => {
        const http = new FetchHttpClient({ baseUrl });
        assert.deepEqual(await http.request({ method: 'GET', url: '/item' }), { data: { _id: 'a' } });
        assert.deepEqual(await http.request({ method: 'GET', url: '/rows' }), {
            data: [{ _id: 'a' }],
            meta: { total: 1, limit: 10, offset: 0 }
        });
        assert.equal(await http.request({ method: 'GET', url: '/empty' }), undefined);
    });

    it('raises the code and detail of a refusal', async () => {
        const error = await refusal('/missing');
        assert.equal(error.status, 404);
        assert.equal(error.code, 'Trajectory::NotFound');
        assert.equal(error.detail, 't-1');
    });

    it('raises the field messages of a refused body', async () => {
        const error = await refusal('/invalid');
        assert.equal(error.code, 'Request::ValidationFailed');
        assert.deepEqual(error.fields, { name: 'too short' });
    });

    it('takes a 403 as permission denied', async () => {
        assert.equal((await refusal('/denied')).isPermissionDenied(), true);
    });

    it('names a refusal without a body by its status', async () => {
        const error = await refusal('/bare');
        assert.equal(error.code, 'Http::502');
        assert.equal(error.status, 502);
    });

    it('raises Network::Unreachable when nothing answers', async () => {
        const http = new FetchHttpClient({ baseUrl: 'http://127.0.0.1:9/api', timeout: 2_000 });
        await assert.rejects(() => http.request({ method: 'GET', url: '/item' }), (error: unknown) => {
            return error instanceof ApiError && error.code === 'Network::Unreachable';
        });
    });
});
