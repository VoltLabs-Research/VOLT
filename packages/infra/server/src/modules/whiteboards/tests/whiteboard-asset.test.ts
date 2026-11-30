import { afterEach, describe, expect, test, vi } from 'vitest';
import Whiteboard from '@modules/whiteboards/models/Whiteboard';
import whiteboardService from '@modules/whiteboards/services/WhiteboardService';
import objectGatewayClient from '@modules/cluster/services/object-gateway/TeamClusterObjectGatewayClient';
import { UpstreamError } from '@shared/errors/upstream-error';
import { ClusterObjectErrors } from '@volt/contracts/modules/cluster/errors';

const whiteboard = {
    id: 'b'.repeat(24),
    team: 'a'.repeat(24),
    storageClusterId: 'c'.repeat(24)
} as unknown as Whiteboard;

describe('a whiteboard asset', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    test('the daemon does not have is Whiteboard::AssetNotFound, not a gateway failure', async () => {
        vi.spyOn(Whiteboard, 'findOneBy').mockResolvedValue(whiteboard);
        vi.spyOn(objectGatewayClient, 'getStream').mockRejectedValue(
            new UpstreamError(ClusterObjectErrors.GatewayFailed('ObjectGateway::ObjectNotFound'), 404)
        );

        await expect(whiteboardService.getWhiteboardAsset(whiteboard.team as string, whiteboard.id, 'missing'))
            .rejects.toMatchObject({
                message: 'Whiteboard::AssetNotFound',
                statusCode: 404
            });
    });

    test('a daemon that failed stays a gateway failure', async () => {
        vi.spyOn(Whiteboard, 'findOneBy').mockResolvedValue(whiteboard);
        vi.spyOn(objectGatewayClient, 'getStream').mockRejectedValue(
            new UpstreamError(ClusterObjectErrors.GatewayFailed('ObjectGateway::Internal'), 500)
        );

        await expect(whiteboardService.getWhiteboardAsset(whiteboard.team as string, whiteboard.id, 'any'))
            .rejects.toMatchObject({ statusCode: 502 });
    });
});
