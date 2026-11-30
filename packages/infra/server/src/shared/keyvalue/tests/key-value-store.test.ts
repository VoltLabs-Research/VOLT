import { describe, expect, test } from 'vitest';
import { useApp } from '@pollium/readable/testing/harness';
import { createApp } from '@/app';
import { getKeyValueStore, sweepExpiredKeyValues } from '@shared/keyvalue/KeyValueStore';

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe('KeyValueStore', () => {
    useApp({ createApp: () => createApp() });

    test('sets, reads, refuses a taken key with ifNotExists and overwrites without it', async () => {
        const store = getKeyValueStore();

        expect(await store.set('a', '1')).toBe(true);
        expect(await store.get('a')).toBe('1');
        expect(await store.set('a', '2', { ifNotExists: true })).toBe(false);
        expect(await store.get('a')).toBe('1');
        expect(await store.set('a', '3')).toBe(true);
        expect(await store.exists('a')).toBe(true);
        expect(await store.exists('missing')).toBe(false);
    });

    test('adjusts a counter from nothing', async () => {
        const store = getKeyValueStore();

        expect(await store.adjust('counter', 1)).toBe(1);
        expect(await store.adjust('counter', 1)).toBe(2);
        expect(await store.adjust('counter', -1)).toBe(1);
    });

    test('forgets an expired key and lets ifNotExists take it again', async () => {
        const store = getKeyValueStore();

        await store.set('expiring', 'old', { ttlMs: 1 });
        await wait(30);

        expect(await store.get('expiring')).toBeNull();
        expect(await store.set('expiring', 'new', { ifNotExists: true })).toBe(true);
        expect(await store.expire('expiring', 60_000)).toBe(true);
        expect(await store.expire('missing', 60_000)).toBe(false);
    });

    test('deletes a lock only with the token that holds it', async () => {
        const store = getKeyValueStore();

        await store.set('lock', 'token-A', { ttlMs: 60_000 });

        expect(await store.deleteIfValue('lock', 'token-B')).toBe(false);
        expect(await store.get('lock')).toBe('token-A');
        expect(await store.deleteIfValue('lock', 'token-A')).toBe(true);
    });

    test('reads many keys in order and deletes only the live ones it reports', async () => {
        const store = getKeyValueStore();

        await store.set('a', '3');
        await store.set('counter', '1');

        expect(await store.getMany(['a', 'missing', 'counter'])).toEqual(['3', null, '1']);
        expect(await store.deleteReturningPresent(['a', 'missing'])).toHaveLength(1);
    });

    test('keeps a set of distinct members until it is deleted', async () => {
        const store = getKeyValueStore();

        await store.setAdd('set', ['x', 'y', 'z'], { ttlMs: 60_000 });
        await store.setAdd('set', ['x'], { ttlMs: 60_000 });
        expect(await store.setCount('set')).toBe(3);

        await store.setRemove('set', ['y']);
        expect((await store.setMembers('set')).sort()).toEqual(['x', 'z']);

        await store.setExpire('set', 60_000);
        expect(await store.setCount('set')).toBe(2);

        await store.deleteSets(['set']);
        expect(await store.setCount('set')).toBe(0);
    });

    test('runs one holder of a lock at a time', async () => {
        const store = getKeyValueStore();
        const order: string[] = [];

        await Promise.all([
            store.withLock('race', async () => {
                order.push('a-enter');
                await wait(120);
                order.push('a-exit');
            }),
            (async () => {
                await wait(20);
                return store.withLock('race', async () => {
                    order.push('b-enter');
                    order.push('b-exit');
                });
            })()
        ]);

        expect(order).toEqual(['a-enter', 'a-exit', 'b-enter', 'b-exit']);
    });

    test('sweeps expired entries', async () => {
        expect(typeof await sweepExpiredKeyValues()).toBe('number');
    });
});
