import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import VoltClient from '../src/core/VoltClient';
import { pageInfo, pageQuery } from '../src/pagination/PaginationResponse';
import type { HttpClient, HttpRequest } from '../src/core/HttpClient';

class RecordingHttp implements HttpClient {
    public readonly requests: HttpRequest[] = [];
    constructor(private readonly responder: (req: HttpRequest) => unknown = () => ({})) {}
    request<T>(req: HttpRequest): Promise<T> {
        this.requests.push(req);
        return Promise.resolve(this.responder(req) as T);
    }
}

describe('VoltClient URL building', () => {
    it('joins base path and sub-path', async () => {
        const http = new RecordingHttp();
        const client = new VoltClient(http, '/trajectories');
        await client.get('/list');
        assert.equal(http.requests[0].url, '/trajectories/list');
    });

    it('scopes a team client under /teams/:teamId, as the server routes it', async () => {
        const http = new RecordingHttp();
        const client = new VoltClient(http, '/containers', { useRBAC: true, getTeamId: () => 'team-1' });
        await client.get('/ps');
        await client.withBasePath('').withTeam('team-2').get('/trajectories');
        assert.deepEqual(http.requests.map((req) => req.url), ['/teams/team-1/containers/ps', '/teams/team-2/trajectories']);
    });

    it('joins a root client\'s paths with one slash', async () => {
        const http = new RecordingHttp();
        const client = new VoltClient(http, '');
        await client.get('/teams/secret-keys/me');
        await client.get('/');
        assert.deepEqual(http.requests.map((req) => req.url), ['/teams/secret-keys/me', '/']);
    });

    it('throws when RBAC is enabled without a team id', async () => {
        const client = new VoltClient(new RecordingHttp(), '/x', { useRBAC: true, getTeamId: () => null });
        await assert.rejects(() => client.get('/y'), /missing teamId/);
    });
});

describe('VoltClient envelope unwrapping', () => {
    it('getUnwrapped reads { data }', async () => {
        const http = new RecordingHttp(() => ({ data: { id: '1' } }));
        const client = new VoltClient(http, '');
        assert.deepEqual(await client.getUnwrapped('/x'), { id: '1' });
    });

    it('getPaginated reads { data, meta } with the fields a server adds to meta', async () => {
        const http = new RecordingHttp(() => ({
            data: [{ id: 'a' }],
            meta: { total: 21, limit: 10, offset: 10, columns: [{ label: 'id' }] }
        }));
        const client = new VoltClient(http, '');
        const page = await client.getPaginated<{ id: string }>('/list', pageQuery(2, 10));
        assert.deepEqual(page.items, [{ id: 'a' }]);
        assert.deepEqual(page.meta, { total: 21, limit: 10, offset: 10, columns: [{ label: 'id' }] });
        assert.deepEqual(http.requests[0].query, { limit: 10, offset: 10 });
        assert.deepEqual(pageInfo(page.meta), { page: 2, totalPages: 3, hasMore: true });
    });

    it('getPaginated refuses an answer that is not a page', async () => {
        const client = new VoltClient(new RecordingHttp(() => ({ data: [{ id: 'a' }] })), '');
        await assert.rejects(() => client.getPaginated('/list'), /paginated answer/);
    });
});

describe('pageInfo', () => {
    it('reads the last page as having no more', () => {
        assert.deepEqual(pageInfo({ total: 21, limit: 10, offset: 20 }), { page: 3, totalPages: 3, hasMore: false });
    });

    it('counts an empty list as one page', () => {
        assert.deepEqual(pageInfo({ total: 0, limit: 10, offset: 0 }), { page: 1, totalPages: 1, hasMore: false });
    });
});

describe('VoltClient in-flight GET deduplication', () => {
    it('coalesces concurrent identical GETs regardless of query key order', async () => {
        let calls = 0;
        let release: (value: unknown) => void = () => {};
        const http: HttpClient = {
            request<T>(): Promise<T> {
                calls += 1;
                return new Promise<T>((resolve) => {
                    release = resolve as (v: unknown) => void;
                });
            }
        };
        const client = new VoltClient(http, '');
        const p1 = client.get('/x', { a: 1, b: 2 });
        const p2 = client.get('/x', { b: 2, a: 1 });
        release({ data: null });
        await Promise.all([p1, p2]);
        assert.equal(calls, 1);
    });

    it('does not coalesce when dedupeGetRequests is false', async () => {
        let calls = 0;
        const http: HttpClient = {
            request<T>(): Promise<T> {
                calls += 1;
                return Promise.resolve({} as T);
            }
        };
        const client = new VoltClient(http, '', { dedupeGetRequests: false });
        await Promise.all([client.get('/x'), client.get('/x')]);
        assert.equal(calls, 2);
    });
});

describe('VoltClient exportFile', () => {
    it('requests a blob response', async () => {
        const http = new RecordingHttp();
        const client = new VoltClient(http, '');
        await client.exportFile('/download');
        assert.equal(http.requests[0].responseType, 'blob');
        assert.equal(http.requests[0].method, 'GET');
    });
});
