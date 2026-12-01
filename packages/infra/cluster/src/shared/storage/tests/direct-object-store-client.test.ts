import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { buffer } from 'node:stream/consumers';
import { gzipSync } from 'node:zlib';
import { DirectObjectStoreClient } from '@shared/storage/DirectObjectStoreClient';
import { isObjectNotFoundError } from '@shared/contracts/types/cluster-object-store';
import type { DaemonConfig } from '@core/config/daemon';
import {
    TEAM_CLUSTER_OBJECT_STORE_BUCKET,
    TEAM_CLUSTER_OBJECT_STORE_DAEMON_ID_HEADER,
    TEAM_CLUSTER_OBJECT_STORE_DAEMON_PASSWORD_HEADER,
    TEAM_CLUSTER_OBJECT_STORE_METADATA_HEADER_PREFIX
} from '@voltstack/daemon-cluster-client';

// A model as every cluster stores it, and as the server's proxy hands it on: gzipped, saying so.
const STORED_MODEL = gzipSync(Buffer.from('a glTF binary'));

describe('DirectObjectStoreClient', () => {
    let server: http.Server;
    let client: DirectObjectStoreClient;
    const requests: http.IncomingHttpHeaders[] = [];

    beforeAll(async () => {
        server = http.createServer((req, res) => {
            requests.push(req.headers);
            if (req.url?.endsWith('/missing.glb.gz')) {
                res.writeHead(404, { 'content-type': 'application/json' });
                res.end(JSON.stringify({ error: 'ClusterObject::GatewayFailed:ObjectGateway::ObjectNotFound' }));
                return;
            }
            res.writeHead(200, {
                'content-type': 'model/gltf-binary',
                'content-encoding': 'gzip',
                'content-length': STORED_MODEL.length,
                [`${TEAM_CLUSTER_OBJECT_STORE_METADATA_HEADER_PREFIX}trajectory`]: 'abc'
            });
            res.end(STORED_MODEL);
        });
        await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

        client = new DirectObjectStoreClient({
            voltCloudUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
            teamClusterId: 'reader-cluster',
            daemonPassword: 'reader-password'
        } as DaemonConfig);
    });

    afterAll(async () => {
        await new Promise<void>((resolve) => server.close(() => resolve()));
    });

    test('reads another cluster\'s object as it is stored, content coding and all', async () => {
        const object = await client.getStream('owner-cluster', TEAM_CLUSTER_OBJECT_STORE_BUCKET.Models, 'trajectory-t/timestep-0.glb.gz');

        expect(await buffer(object.stream)).toEqual(STORED_MODEL);
        expect(object.contentLength).toBe(STORED_MODEL.length);
        expect(object.contentEncoding).toBe('gzip');
        expect(object.contentType).toBe('model/gltf-binary');
        expect(object.metadata).toEqual({ trajectory: 'abc' });
        expect(requests.at(-1)).toMatchObject({
            [TEAM_CLUSTER_OBJECT_STORE_DAEMON_ID_HEADER]: 'reader-cluster',
            [TEAM_CLUSTER_OBJECT_STORE_DAEMON_PASSWORD_HEADER]: 'reader-password'
        });
    });

    test('answers a missing object as not found, with the proxy\'s code', async () => {
        const read = client.getStream('owner-cluster', TEAM_CLUSTER_OBJECT_STORE_BUCKET.Models, 'trajectory-t/missing.glb.gz');

        await expect(read).rejects.toMatchObject({
            statusCode: 404,
            code: 'ClusterObject::GatewayFailed:ObjectGateway::ObjectNotFound'
        });
        expect(isObjectNotFoundError(await read.catch((error: unknown) => error))).toBe(true);
    });
});
