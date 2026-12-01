// A Node program the programs smoke runs in the node runner, built as the backends are (async syntax
// lowered, scripts/lowered-async.mjs): checks that an AsyncLocalStorage store set by run() is the store
// of everything scheduled under it, and of nothing else. Answers each check's store beside the one Node
// gives.
import { AsyncLocalStorage, AsyncResource } from 'node:async_hooks';

const storage = new AsyncLocalStorage<string>();
const other = new AsyncLocalStorage<string>();

const delay = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const storeAfter = (schedule: (resume: () => void) => void): Promise<string | undefined> =>
    new Promise((resolve) => schedule(() => resolve(storage.getStore())));

async function* frames(count: number): AsyncGenerator<string>{
    for(let index = 0; index < count; index++){
        await delay(1);
        yield `${storage.getStore()}:${index}`;
    }
}

type Check = [name: string, seen: () => Promise<unknown> | unknown, expected: unknown];

const CHECKS: Check[] = [
    ['await', () => storage.run('await', async () => {
        await null;
        await delay(2);
        return storage.getStore();
    }), 'await'],
    ['setTimeout', () => storage.run('timeout', () => storeAfter((resume) => setTimeout(resume, 1))), 'timeout'],
    ['setInterval', () => storage.run('interval', () => storeAfter((resume) => {
        let ticks = 0;
        const interval = setInterval(() => {
            if(++ticks === 2){
                clearInterval(interval);
                resume();
            }
        }, 1);
    })), 'interval'],
    ['setImmediate', () => storage.run('immediate', () => storeAfter((resume) => setImmediate(resume))), 'immediate'],
    ['nextTick', () => storage.run('tick', () => storeAfter((resume) => process.nextTick(resume))), 'tick'],
    ['queueMicrotask', () => storage.run('microtask', () => storeAfter((resume) => queueMicrotask(resume))), 'microtask'],
    ['then', () => storage.run('then', () => Promise.resolve(1).then((value) => value + 1).then(() => storage.getStore())), 'then'],
    ['catch', () => storage.run('catch', () => Promise.reject(new Error('refused')).catch(() => storage.getStore())), 'catch'],
    ['finally', () => storage.run('finally', () => {
        let seen: string | undefined;
        return delay(1).finally(() => {
            seen = storage.getStore();
        }).then(() => seen);
    }), 'finally'],
    ['asyncGenerator', () => storage.run('generator', async () => {
        const seen: Array<string | undefined> = [];
        for await (const frame of frames(3)){
            seen.push(frame, storage.getStore());
        }
        return seen;
    }), ['generator:0', 'generator', 'generator:1', 'generator', 'generator:2', 'generator']],
    ['messagePort', () => storage.run('port', () => storeAfter((resume) => {
        const { port1, port2 } = new MessageChannel();
        port1.onmessage = () => {
            port1.close();
            resume();
        };
        port2.postMessage('ping');
    })), 'port'],
    ['eventListener', () => storage.run('listener', () => storeAfter((resume) => {
        const { port1, port2 } = new MessageChannel();
        port1.addEventListener('message', () => {
            port1.close();
            resume();
        }, { once: true });
        port1.start();
        port2.postMessage('ping');
    })), 'listener'],
    // Two requests at once, each resuming between the other's awaits.
    ['concurrentRuns', () => Promise.all(['first', 'second'].map((name) => storage.run(name, async () => {
        const seen: Array<string | undefined> = [];
        for(let step = 0; step < 4; step++){
            await delay(name === 'first' ? step : 4 - step);
            seen.push(storage.getStore());
        }
        return seen;
    }))), [['first', 'first', 'first', 'first'], ['second', 'second', 'second', 'second']]],
    ['nestedStorages', () => storage.run('outer', () => other.run('inner', async () => {
        await delay(1);
        return [storage.getStore(), other.getStore()];
    })), ['outer', 'inner']],
    ['exit', () => storage.run('exited', () => storage.exit(async () => {
        await delay(1);
        return storage.getStore();
    })), undefined],
    ['asyncResource', () => {
        const resource = storage.run('resource', () => new AsyncResource('smoke'));
        return storage.run('caller', () => resource.runInAsyncScope(() => storage.getStore()));
    }, 'resource'],
    ['asyncResourceBind', () => {
        const bound = storage.run('bound', () => AsyncResource.bind(() => storage.getStore()));
        return storage.run('caller', () => bound());
    }, 'bound'],
    ['enterWith', () => storage.run('before', async () => {
        await delay(1);
        storage.enterWith('entered');
        await delay(1);
        return storage.getStore();
    }), 'entered'],
    // What a callback enters stays with it: the next timer runs in its own context.
    ['enterWithContained', async () => {
        await new Promise<void>((resolve) => setTimeout(() => {
            storage.enterWith('leaked');
            resolve();
        }, 1));
        return storeAfter((resume) => setTimeout(resume, 1));
    }, undefined],
    ['outsideRun', () => storage.getStore(), undefined]
];

export default async (): Promise<{ passed: boolean; failed: Record<string, { seen: unknown; expected: unknown }> }> => {
    const failed: Record<string, { seen: unknown; expected: unknown }> = {};
    for(const [name, check, expected] of CHECKS){
        const seen = await check();
        if(JSON.stringify(seen) !== JSON.stringify(expected)){
            failed[name] = { seen, expected };
        }
    }
    return { passed: Object.keys(failed).length === 0, failed };
};
