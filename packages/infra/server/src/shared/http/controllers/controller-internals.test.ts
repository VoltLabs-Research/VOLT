import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { buildControllerParams } from '@shared/http/controllers/controller-internals';
import type { AuthenticatedRequest } from '@shared/contracts/types/AuthenticatedRequest';

const request = (overrides: Partial<AuthenticatedRequest>): AuthenticatedRequest => ({
    params: {},
    query: {},
    body: {},
    headers: {},
    socket: { remoteAddress: '127.0.0.1' },
    userId: 'user-a',
    ...overrides
} as unknown as AuthenticatedRequest);

describe('buildControllerParams', () => {
    test('keeps the path ids the guards checked over the query and the body', () => {
        const params = buildControllerParams(request({
            params: {
                teamId: 'team-a',
                teamClusterId: 'cluster-a'
            },
            query: {
                teamId: 'team-b',
                teamClusterId: 'cluster-b'
            },
            body: {
                teamId: 'team-c',
                teamClusterId: 'cluster-c',
                password: 'secret'
            }
        }));

        assert.equal(params.teamId, 'team-a');
        assert.equal(params.teamClusterId, 'cluster-a');
        assert.equal(params.password, 'secret');
    });

    test('lets the body win over the query for fields the path does not carry', () => {
        const params = buildControllerParams(request({
            query: {
                name: 'from-query',
                limit: '5'
            },
            body: { name: 'from-body' }
        }));

        assert.equal(params.name, 'from-body');
        assert.equal(params.limit, 5);
    });

    test('never takes what authentication or the upload set from the query or the body', () => {
        const params = buildControllerParams(request({
            query: { secretKeyTeamId: 'team-b' },
            body: {
                userId: 'user-b',
                secretKeyId: 'key-b',
                file: { buffer: 'x' }
            },
            secretKeyId: 'key-a',
            secretKeyTeamId: 'team-a'
        }));

        assert.equal(params.userId, 'user-a');
        assert.equal(params.secretKeyId, 'key-a');
        assert.equal(params.secretKeyTeamId, 'team-a');
        assert.equal(params.file, undefined);
    });
});
