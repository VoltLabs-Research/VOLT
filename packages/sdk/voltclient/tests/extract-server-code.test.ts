import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import extractServerCode, { extractFieldErrors } from '../src/errors/extract-server-code';

describe('extractServerCode', () => {
    it('reads the error of a Readable refusal', () => {
        assert.equal(extractServerCode({ error: 'Team::NotFound' }), 'Team::NotFound');
        assert.equal(extractServerCode({ error: 'Team::NotFound:t-1' }), 'Team::NotFound:t-1');
    });

    it('returns plain strings as-is', () => {
        assert.equal(extractServerCode('Team::NotFound'), 'Team::NotFound');
    });

    it('returns undefined for anything else', () => {
        assert.equal(extractServerCode(undefined), undefined);
        assert.equal(extractServerCode(42), undefined);
        assert.equal(extractServerCode({}), undefined);
        assert.equal(extractServerCode({ error: '' }), undefined);
        assert.equal(extractServerCode({ error: { code: 'A::B' } }), undefined);
    });
});

describe('extractFieldErrors', () => {
    it('reads the per-field messages of a refused body', () => {
        assert.deepEqual(
            extractFieldErrors({ error: 'Request::ValidationFailed', errors: { name: 'too short', age: 3 } }),
            { name: 'too short' }
        );
    });

    it('is empty without them', () => {
        assert.deepEqual(extractFieldErrors({ error: 'X::Y' }), {});
        assert.deepEqual(extractFieldErrors(null), {});
    });
});
