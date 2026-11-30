import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { toBytes } from '../src/contracts/bytes';

const payload = Uint8Array.from([1, 2, 3, 250]);

describe('toBytes', () => {
    it('reads bytes that went through a JSON hop', () => {
        const buffer = Buffer.from(payload);
        assert.deepEqual(toBytes(buffer.toJSON()), payload);
        assert.deepEqual(toBytes({ ...Array.from(buffer) }), payload);
        assert.deepEqual(toBytes(payload.buffer), payload);
    });

    it('refuses what is not bytes', () => {
        assert.throws(() => toBytes('not bytes'), TypeError);
    });
});
