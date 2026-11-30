import { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { describe, expect, test } from 'vitest';
import { TEAM_CLUSTER_OBJECT_STORE_BUCKET as BUCKET } from '@voltstack/daemon-cluster-client';
import { TrajectoryCloneCommand } from '@modules/trajectory/commands/TrajectoryCloneCommand';
import type { ClusterObjectStore } from '@shared/contracts/types/cluster-object-store';

// One cluster's objects in memory, listed a page of two at a time so the clone has to follow cursors.
const memoryStore = (seed: Record<string, string>) => {
    const objects = new Map(Object.entries(seed).map(([key, body]) => [key, Buffer.from(body)]));
    const store: ClusterObjectStore = {
        head: () => { throw new Error('unused'); },
        putObject: () => { throw new Error('unused'); },
        getStream: async (_owner, bucket, objectKey) => {
            const body = objects.get(`${bucket}/${objectKey}`);
            if (!body) throw Object.assign(new Error('missing'), { code: 'NotFound' });
            return {
                stream: Readable.from([body]),
                contentLength: body.length,
                metadata: {}
            };
        },
        putObjectStream: async ({ bucket, objectKey, stream }) => {
            objects.set(`${bucket}/${objectKey}`, await buffer(stream));
        },
        list: async (_owner, { bucket, prefix, cursor }) => {
            const keys = [...objects.keys()].filter((key) => key.startsWith(`${bucket}/${prefix}`)).map((key) => key.slice(bucket.length + 1)).sort();
            const start = cursor ? Number(cursor) : 0;
            const page = keys.slice(start, start + 2);
            return {
                keys: page,
                objects: [],
                nextCursor: start + 2 < keys.length ? String(start + 2) : undefined
            };
        }
    };
    return {
        store,
        objects
    };
};

describe('trajectory clone', () => {
    test('copies the frames, the columnar atoms, the models and the previews under the new id', async () => {
        const { store, objects } = memoryStore({
            [`${BUCKET.Dumps}/trajectory-src/timestep-0.dump.zst`]: 'dump 0',
            [`${BUCKET.Dumps}/trajectory-src/timestep-10.dump.zst`]: 'dump 10',
            [`${BUCKET.Trajectories}/trajectory-src/trajectory.parquet`]: 'parquet',
            [`${BUCKET.Trajectories}/trajectory-src/elements.json`]: '{}',
            [`${BUCKET.Models}/trajectory-src/timestep-0.glb.zst`]: 'glb 0',
            [`${BUCKET.Rasterizer}/trajectory-src/previews/timestep-10.png`]: 'png',
            [`${BUCKET.Dumps}/trajectory-other/timestep-0.dump.zst`]: 'not this one'
        });

        const result = await new TrajectoryCloneCommand(store).clone({
            sourceTrajectoryId: 'src',
            destinationTrajectoryId: 'dst',
            sourceClusterId: 'c',
            destinationClusterId: 'c',
            frames: [{ timestep: 0 }, { timestep: 10 }]
        });

        expect(result.copiedFrames).toBe(2);
        expect([...objects.keys()].filter((key) => key.includes('trajectory-dst/')).sort()).toEqual([
            `${BUCKET.Dumps}/trajectory-dst/timestep-0.dump.zst`,
            `${BUCKET.Dumps}/trajectory-dst/timestep-10.dump.zst`,
            `${BUCKET.Models}/trajectory-dst/timestep-0.glb.zst`,
            `${BUCKET.Rasterizer}/trajectory-dst/previews/timestep-10.png`,
            `${BUCKET.Trajectories}/trajectory-dst/elements.json`,
            `${BUCKET.Trajectories}/trajectory-dst/trajectory.parquet`
        ].sort());
        expect(objects.get(`${BUCKET.Trajectories}/trajectory-dst/trajectory.parquet`)?.toString()).toBe('parquet');
    });

    test('refuses a source that is missing a frame the server listed', async () => {
        const { store } = memoryStore({ [`${BUCKET.Dumps}/trajectory-src/timestep-0.dump.zst`]: 'dump 0' });

        await expect(new TrajectoryCloneCommand(store).clone({
            sourceTrajectoryId: 'src',
            destinationTrajectoryId: 'dst',
            sourceClusterId: 'c',
            destinationClusterId: 'c',
            frames: [{ timestep: 0 }, { timestep: 10 }]
        })).rejects.toThrow('DaemonTrajectory::CloneMissingFrames:1');
    });
});
