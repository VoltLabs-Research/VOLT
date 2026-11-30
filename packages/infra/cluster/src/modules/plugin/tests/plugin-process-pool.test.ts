import { afterEach, describe, expect, test, vi } from 'vitest';
import { PluginProcessPool } from '@modules/plugin/services/runtime/PluginProcessPool';

// A process that becomes ready when the test says so, as an interpreter that is still loading.
const started: Array<{ ready: () => void }> = [];

vi.mock('@modules/plugin/services/runtime/PluginProcessChannel', () => ({
    PluginProcessChannel: class {
        isClosed = false;
        readonly poolKey: string;
        readonly #ready: Promise<void>;

        constructor(_input: unknown, poolKey: string){
            this.poolKey = poolKey;
            let ready = (): void => {};
            this.#ready = new Promise<void>((resolve) => { ready = resolve; });
            started.push({ ready });
        }

        onceTerminated(): void {}

        waitUntilReady(): Promise<void> {
            return this.#ready;
        }

        async destroy(): Promise<void> {
            this.isClosed = true;
        }
    }
}));

vi.mock('@modules/plugin/services/runtime/plugin-process-memory-guard', () => ({
    PluginProcessMemoryGuard: class {
        async hasHeadroomForSpawn(): Promise<boolean> {
            return true;
        }
    }
}));

const spawnInput = {
    pluginId: 'plugin',
    commandPath: '/usr/bin/python3',
    stubPath: '/stub.py',
    pluginRoot: '/plugin',
    entrypointScript: 'main.py',
    env: {}
};

describe('PluginProcessPool', () => {
    afterEach(() => {
        started.length = 0;
        vi.unstubAllEnvs();
    });

    test('a process that is still starting holds its slot', async () => {
        vi.stubEnv('PLUGIN_PROCESS_POOL_MAX', '2');
        vi.stubEnv('PLUGIN_PROCESS_POOL_MAX_MEMORY_MB', '1000000');
        const pool = new PluginProcessPool();

        const acquisitions = [pool.acquire(spawnInput), pool.acquire(spawnInput), pool.acquire(spawnInput)];
        await vi.waitFor(() => expect(started).toHaveLength(2));
        // The third request waits for a slot instead of starting a third interpreter.
        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(started).toHaveLength(2);

        started.forEach((process) => process.ready());
        const [first] = await Promise.all(acquisitions.slice(0, 2));
        pool.release(first);
        await expect(acquisitions[2]).resolves.toBe(first);
        expect(started).toHaveLength(2);
    });
});
