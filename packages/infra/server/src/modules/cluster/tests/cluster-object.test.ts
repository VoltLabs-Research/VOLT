import { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { describe, expect, test, vi } from 'vitest';
import { useApp } from '@pollium/readable/testing/harness';
import { createApp } from '@/app';
import objectGatewayClient from '@modules/cluster/services/object-gateway/TeamClusterObjectGatewayClient';
import clusterObjectSignedUrlService from '@modules/cluster/services/object-store/ClusterObjectSignedUrlService';
import { generateEntityId } from '@shared/persistence/entity-id';

const TEAM_ID = generateEntityId();
const OBJECT = Buffer.from('a part of a trajectory upload');

const signedWriteUrl = async (contentLength: number): Promise<string> => (await clusterObjectSignedUrlService.createToken({
    kind: 'cluster-object',
    operation: 'write',
    teamId: TEAM_ID,
    userId: generateEntityId(),
    ownerClusterId: generateEntityId(),
    bucket: 'trajectories',
    objectKey: 'uploads/part-1',
    resourceKind: 'trajectory',
    resourceId: generateEntityId(),
    contentLength
})).url;

describe('cluster objects', () => {
    const ctx = useApp({ createApp: () => createApp() });

    test('hands a signed PUT to the daemon as the request stream, any content type', async () => {
        let received: Buffer | undefined;
        let wasStream = false;
        vi.spyOn(objectGatewayClient, 'putStream').mockImplementation(async (_clusterId, request) => {
            wasStream = request.stream instanceof Readable;
            received = await buffer(request.stream);
        });

        const res = await ctx.app.inject({
            method: 'PUT',
            url: await signedWriteUrl(OBJECT.length),
            headers: {
                'content-type': 'application/x-volt-dump',
                'content-length': String(OBJECT.length)
            },
            payload: OBJECT
        });

        expect(res.statusCode).toBe(201);
        expect(res.body).toBe('');
        expect(wasStream).toBe(true);
        expect(received).toEqual(OBJECT);
    });

    test('refuses a part whose size is not the one it was signed for', async () => {
        const putStream = vi.spyOn(objectGatewayClient, 'putStream').mockResolvedValue();

        const res = await ctx.app.inject({
            method: 'PUT',
            url: await signedWriteUrl(OBJECT.length + 1),
            headers: {
                'content-type': 'application/octet-stream',
                'content-length': String(OBJECT.length)
            },
            payload: OBJECT
        });

        expect(res.statusCode).toBe(400);
        expect(res.json()).toEqual({ error: 'ClusterObject::ContentLengthMismatch' });
        expect(putStream).not.toHaveBeenCalled();
    });

    test('refuses an object URL it did not sign', async () => {
        const res = await ctx.app.inject({
            method: 'PUT',
            url: `/api/teams/${TEAM_ID}/cluster-objects/not-a-token`,
            headers: { 'content-length': '1' },
            payload: 'x'
        });

        expect(res.statusCode).toBe(401);
        expect(res.json()).toEqual({ error: 'ClusterObject::InvalidSignedUrl' });
    });
});
