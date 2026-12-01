import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { DaemonConfig } from '@core/config/daemon';
import { ObjectGatewayServer } from '@shared/http/ObjectGatewayServer';
import { FilesystemObjectStore } from '@shared/storage/FilesystemObjectStore';
import {
    TEAM_CLUSTER_DIRECT_ACCESS_TOKEN_HEADER,
    TEAM_CLUSTER_OBJECT_GATEWAY_BASE_PATH,
    TEAM_CLUSTER_OBJECT_GATEWAY_EXPOSURE_ID,
    TEAM_CLUSTER_OBJECT_GATEWAY_EXPOSURE_NAME,
    TEAM_CLUSTER_OBJECT_STORE_BUCKET,
    TEAM_CLUSTER_SERVICE_EXPOSURE,
    signTeamClusterDirectAccessToken,
    verifyTeamClusterDirectAccessToken
} from '@voltstack/daemon-cluster-client';

const TEAM_CLUSTER_ID = 'a'.repeat(24);
const PASSWORD = 'daemon-password';
const BUCKET = TEAM_CLUSTER_OBJECT_STORE_BUCKET.Dumps;
const OBJECT_KEY = 'trajectories/t 1/frame%0.dump';
const BODY = Buffer.from('0123456789abcdefghij');

const objectPath = (objectKey = OBJECT_KEY): string => (
    `${TEAM_CLUSTER_OBJECT_GATEWAY_BASE_PATH}/buckets/${BUCKET}/objects/${objectKey.split('/').map(encodeURIComponent).join('/')}`
);

interface Answer {
    status: number;
    headers: Record<string, string | string[] | undefined>;
    body: Buffer;
}

describe('ObjectGatewayServer on Readable', () => {
    let root: string;
    let server: ObjectGatewayServer;
    let origin: string;
    let token: string;

    // node:http rather than fetch: fetch cannot send a streamed body with a content-length.
    const send = (method: string, url: string, options: { headers?: Record<string, string>; chunks?: Buffer[] } = {}): Promise<Answer> => (
        new Promise((resolve, reject) => {
            const req = httpRequest(`${origin}${url}`, {
 method, headers: options.headers 
}, (res) => {
                const parts: Buffer[] = [];
                res.on('data', (chunk: Buffer) => parts.push(chunk));
                res.on('end', () => resolve({
 status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(parts) 
}));
            });
            req.on('error', reject);
            const writeNext = (index: number): void => {
                const chunk = options.chunks?.[index];
                if (!chunk) {
                    req.end();
                    return;
                }
                req.write(chunk);
                setTimeout(() => writeNext(index + 1), 5);
            };
            writeNext(0);
        })
    );

    const signed = (headers: Record<string, string> = {}): Record<string, string> => ({
        [TEAM_CLUSTER_DIRECT_ACCESS_TOKEN_HEADER]: token,
        ...headers
    });

    const json = (answer: Answer): unknown => JSON.parse(answer.body.toString('utf8'));

    beforeAll(async () => {
        root = await mkdtemp(path.join(tmpdir(), 'volt-object-gateway-'));
        const config = {
            port: 0,
            host: '127.0.0.1',
            teamClusterId: TEAM_CLUSTER_ID,
            objectStoreRoot: root,
            bucketPrefix: '',
            allowedBuckets: [BUCKET]
        } as unknown as DaemonConfig;
        const objectStore = new FilesystemObjectStore(config);
        await objectStore.ensureBuckets();

        server = new ObjectGatewayServer(config, objectStore, {
            verifyDirectAccessToken: (value) => verifyTeamClusterDirectAccessToken(value, PASSWORD)
        });
        await server.start();
        const exposure = server.getExposure();
        origin = `http://${exposure.targetHost}:${exposure.targetPort}`;

        token = await signTeamClusterDirectAccessToken({
            requesterKind: 'server',
            requesterId: 'server',
            ownerClusterId: TEAM_CLUSTER_ID,
            teamId: TEAM_CLUSTER_ID,
            exposureId: TEAM_CLUSTER_OBJECT_GATEWAY_EXPOSURE_ID,
            exposureName: TEAM_CLUSTER_OBJECT_GATEWAY_EXPOSURE_NAME,
            accessMode: TEAM_CLUSTER_SERVICE_EXPOSURE.AccessMode.Http
        }, PASSWORD);
    });

    afterAll(async () => {
        await server?.stop();
        await rm(root, {
 recursive: true, force: true 
});
    });

    it('stores a streamed PUT with its content type and metadata headers', async () => {
        const answer = await send('PUT', objectPath(), {
            headers: signed({
                'content-type': 'text/plain',
                'content-length': String(BODY.length),
                'x-object-meta-frame': '42'
            }),
            chunks: [BODY.subarray(0, 7), BODY.subarray(7, 13), BODY.subarray(13)]
        });

        expect(answer.status).toBe(201);
        expect(answer.body.length).toBe(0);
    });

    it('answers HEAD with the object headers and no body', async () => {
        const answer = await send('HEAD', objectPath(), { headers: signed() });

        expect(answer.status).toBe(200);
        expect(answer.headers['content-length']).toBe(String(BODY.length));
        expect(answer.headers['content-type']).toBe('text/plain');
        expect(answer.headers['x-object-meta-frame']).toBe('42');
        expect(answer.headers.etag).toBeTruthy();
        expect(answer.headers['last-modified']).toBeTruthy();
        expect(answer.body.length).toBe(0);
    });

    it('answers a GET with Range as 206 with the slice', async () => {
        const answer = await send('GET', objectPath(), { headers: signed({ range: 'bytes=5-9' }) });

        expect(answer.status).toBe(206);
        expect(answer.headers['content-range']).toBe(`bytes 5-9/${BODY.length}`);
        expect(answer.headers['content-length']).toBe('5');
        expect(answer.headers['accept-ranges']).toBe('bytes');
        expect(answer.headers['x-object-meta-frame']).toBe('42');
        expect(answer.body.toString()).toBe('56789');
    });

    it('answers a whole GET with the body', async () => {
        const answer = await send('GET', objectPath(), { headers: signed() });

        expect(answer.status).toBe(200);
        expect(answer.body.equals(BODY)).toBe(true);
    });

    it('refuses a range past the end with 416', async () => {
        const answer = await send('GET', objectPath(), { headers: signed({ range: 'bytes=100-200' }) });

        expect(answer.status).toBe(416);
        expect(json(answer)).toEqual({ error: 'ObjectGateway::RangeNotSatisfiable' });
    });

    it('lists the bucket as { data }', async () => {
        const answer = await send('GET', `${TEAM_CLUSTER_OBJECT_GATEWAY_BASE_PATH}/buckets/${BUCKET}/objects?prefix=trajectories/`, { headers: signed() });

        expect(answer.status).toBe(200);
        expect(json(answer)).toMatchObject({ data: { keys: [OBJECT_KEY] } });
    });

    it('answers a missing object with ObjectGateway::ObjectNotFound', async () => {
        const answer = await send('GET', objectPath('nope.dump'), { headers: signed() });

        expect(answer.status).toBe(404);
        expect(json(answer)).toEqual({ error: 'ObjectGateway::ObjectNotFound' });
    });

    it('refuses a missing or bad token before anything else', async () => {
        const missing = await send('GET', objectPath());
        const bad = await send('PUT', objectPath(), {
            headers: {
 [TEAM_CLUSTER_DIRECT_ACCESS_TOKEN_HEADER]: 'not-a-token', 'content-length': '3' 
},
            chunks: [Buffer.from('abc')]
        });

        expect(missing.status).toBe(401);
        expect(json(missing)).toEqual({ error: 'ObjectGateway::DirectAccessTokenRequired' });
        expect(bad.status).toBe(401);
        expect(json(bad)).toEqual({ error: 'ObjectGateway::InvalidDirectAccessToken' });
    });

    it('answers an unknown route of its API with ObjectGateway::RouteNotFound, to a signed caller only', async () => {
        const signedAnswer = await send('GET', `${TEAM_CLUSTER_OBJECT_GATEWAY_BASE_PATH}/elsewhere`, { headers: signed() });
        const stranger = await send('GET', `${TEAM_CLUSTER_OBJECT_GATEWAY_BASE_PATH}/elsewhere`);
        const outside = await send('GET', '/elsewhere');

        expect(signedAnswer.status).toBe(404);
        expect(json(signedAnswer)).toEqual({ error: 'ObjectGateway::RouteNotFound' });
        expect(stranger.status).toBe(401);
        expect(outside.status).toBe(404);
        expect(json(outside)).toEqual({ error: 'Request::NotFound' });
    });

    it('answers a method the route does not take with 405 and Allow', async () => {
        const onObject = await send('POST', objectPath(), { headers: signed() });
        const onCollection = await send('PATCH', `${TEAM_CLUSTER_OBJECT_GATEWAY_BASE_PATH}/buckets/${BUCKET}/objects`, { headers: signed() });

        expect(onObject.status).toBe(405);
        expect(onObject.headers.allow).toBe('GET, HEAD, PUT, DELETE');
        expect(json(onObject)).toEqual({ error: 'ObjectGateway::MethodNotAllowed' });
        expect(onCollection.status).toBe(405);
        expect(onCollection.headers.allow).toBe('GET, DELETE');
    });

    it('refuses a bucket it does not serve', async () => {
        const answer = await send('GET', `${TEAM_CLUSTER_OBJECT_GATEWAY_BASE_PATH}/buckets/other/objects`, { headers: signed() });

        expect(answer.status).toBe(403);
        expect(json(answer)).toEqual({ error: 'ObjectGateway::BucketNotAllowed:other' });
    });

    it('deletes the object, then answers 404 for it', async () => {
        const deleted = await send('DELETE', objectPath(), { headers: signed() });
        const after = await send('HEAD', objectPath(), { headers: signed() });

        expect(deleted.status).toBe(204);
        expect(after.status).toBe(404);
    });
});
