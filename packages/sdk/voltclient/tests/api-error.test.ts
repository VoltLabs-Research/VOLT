import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import ApiError from '../src/errors/ApiError';

describe('ApiError', () => {
    it('exposes code, status and a friendly message for SDK-generated codes', () => {
        const err = new ApiError('Http::404', 404);
        assert.equal(err.code, 'Http::404');
        assert.equal(err.status, 404);
        assert.equal(err.getFriendlyMessage(), 'Resource not found');
        assert.ok(err instanceof Error);
    });

    it('falls back to the code as the message for unknown server codes', () => {
        const err = new ApiError('Team::SomethingNew');
        assert.equal(err.message, 'Team::SomethingNew');
    });

    it('splits the detail off the code', () => {
        const err = new ApiError('Trajectory::NotFound:t-1', 404);
        assert.equal(err.code, 'Trajectory::NotFound');
        assert.equal(err.detail, 't-1');
        assert.equal(new ApiError('Trajectory::NotFound').detail, undefined);
    });

    it('carries the field messages it was given', () => {
        const err = new ApiError('Request::ValidationFailed', 400, undefined, { fields: { name: 'too short' } });
        assert.deepEqual(err.fields, { name: 'too short' });
        assert.deepEqual(new ApiError('X::Y').fields, {});
    });

    it('takes a 403 as permission denied, whatever its code', () => {
        assert.equal(new ApiError('Team::Forbidden', 403).isPermissionDenied(), true);
        assert.equal(new ApiError('Http::403').isPermissionDenied(), true);
        assert.equal(new ApiError('Http::404', 404).isPermissionDenied(), false);
        assert.equal(new ApiError('Auth::Unauthorized', 401).isPermissionDenied(), false);
        assert.equal(ApiError.isRBACError(new ApiError('Team::Forbidden', 403)), true);
        assert.equal(ApiError.isRBACError(new Error('x')), false);
    });
});
