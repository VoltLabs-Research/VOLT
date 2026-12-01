// Node's async_hooks over the worker's async context (./async-context): a store set by run() or
// enterWith() is the store of everything scheduled under it, awaits, timers and events included.
import { bindToContext, currentContext, enterContext, runInContext } from './async-context';
import type { AsyncContext } from './async-context';

type Callback<R> = (...args: unknown[]) => R;

const withStore = (context: AsyncContext, storage: object, store: unknown): AsyncContext =>
    new Map(context).set(storage, store);

const withoutStore = (context: AsyncContext, storage: object): AsyncContext => {
    if(!context.has(storage)){
        return context;
    }
    const next = new Map(context);
    next.delete(storage);
    return next;
};

export class AsyncLocalStorage<T> {
    // disable() leaves every context without a store until run() or enterWith() sets one again.
    #enabled = true;

    static bind<F extends (...args: never[]) => unknown>(callback: F): F {
        return bindToContext(callback as unknown as Callback<unknown>) as unknown as F;
    }

    static snapshot(): <R>(callback: Callback<R>, ...args: unknown[]) => R {
        const context = currentContext();
        return (callback, ...args) => runInContext(context, () => callback(...args));
    }

    getStore(): T | undefined {
        return this.#enabled ? currentContext().get(this) as T | undefined : undefined;
    }

    run<R>(store: T, callback: Callback<R>, ...args: unknown[]): R {
        this.#enabled = true;
        return runInContext(withStore(currentContext(), this, store), () => callback(...args));
    }

    exit<R>(callback: Callback<R>, ...args: unknown[]): R {
        return runInContext(withoutStore(currentContext(), this), () => callback(...args));
    }

    enterWith(store: T): void {
        this.#enabled = true;
        enterContext(withStore(currentContext(), this, store));
    }

    disable(): void {
        this.#enabled = false;
    }
}

// Runs callbacks in the context it was made in: what a library that queues work of its own (Fastify's
// body parsing among them) hands back to the code that asked for it.
export class AsyncResource {
    readonly #context = currentContext();

    constructor(readonly type: string, _options?: unknown){}

    runInAsyncScope<R>(callback: Callback<R>, thisArg?: unknown, ...args: unknown[]): R {
        return runInContext(this.#context, () => callback.apply(thisArg, args));
    }

    bind<F extends (...args: never[]) => unknown>(callback: F, thisArg?: unknown): F & { asyncResource: AsyncResource } {
        const resource = this;
        const bound = function(this: unknown, ...args: unknown[]): unknown {
            return resource.runInAsyncScope(callback as unknown as Callback<unknown>, thisArg === undefined ? this : thisArg, ...args);
        };
        return Object.assign(bound, { asyncResource: this }) as unknown as F & { asyncResource: AsyncResource };
    }

    emitDestroy(): this {
        return this;
    }

    static bind<F extends (...args: never[]) => unknown>(callback: F, type?: string, thisArg?: unknown): F & { asyncResource: AsyncResource } {
        return new AsyncResource(type ?? 'bound-anonymous-fn').bind(callback, thisArg);
    }
}

export const createHook = (): { enable(): void; disable(): void } => ({ enable(){}, disable(){} });

export const executionAsyncId = (): number => 1;

export const triggerAsyncId = (): number => 0;

export default { AsyncLocalStorage, AsyncResource, createHook, executionAsyncId, triggerAsyncId };
