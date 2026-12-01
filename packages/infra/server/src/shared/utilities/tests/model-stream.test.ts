import { describe, expect, test } from 'vitest';
import { Readable } from 'node:stream';
import { getModelStream, stripModelEncoding } from '@shared/utilities/model-stream';

describe('model streams', () => {
    test('a model is sent as stored, gzip-encoded and cacheable for good', async () => {
        const stream = Readable.from([Buffer.from('gz')]);
        const lastModified = new Date('2026-11-01T00:00:00Z');
        const requested: string[] = [];
        const output = await getModelStream({
            getStream: async (_cluster, bucket, objectKey) => {
                requested.push(`${bucket}/${objectKey}`);
                return {
                    stream,
                    contentLength: 2,
                    etag: 'abc',
                    lastModified,
                    metadata: {},
                    headers: {}
                };
            }
        }, 'cluster-1', 'trajectory-t/timestep-10.glb.gz');

        expect(output.body).toBe(stream);
        expect(requested).toEqual(['volt-models/trajectory-t/timestep-10.glb.gz']);
        expect(output.contentType).toBe('model/gltf-binary');
        expect(output.headers).toEqual({
            'x-content-type-options': 'nosniff',
            'content-encoding': 'gzip',
            'cache-control': 'public, max-age=31536000, immutable',
            'content-disposition': 'inline; filename="timestep-10.glb"',
            'content-length': 2,
            etag: 'abc',
            'last-modified': lastModified.toUTCString()
        });
    });

    test('only model objects are served as models', async () => {
        await expect(getModelStream({ getStream: async () => { throw new Error('unreachable'); } }, 'c', 'a/b.dump.zst'))
            .rejects.toThrow('SceneArtifact::NotGlb');
    });

    test('sidecars keep the name of the model without its encoding', () => {
        expect(stripModelEncoding('a/b/primary-exposure.glb.gz')).toBe('a/b/primary-exposure.glb');
        expect(stripModelEncoding('a/b/primary-exposure.glb')).toBe('a/b/primary-exposure.glb');
    });
});
