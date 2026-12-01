// Node carries an async context from where a callback is scheduled to where it runs, so that
// AsyncLocalStorage's stores follow awaits, promise callbacks, timers and the events of resources
// made under them. Browsers have none yet (TC39 AsyncContext), so a worker carries its own, as zone.js
// does: whatever schedules a callback captures the context current then, and the callback runs in it.
// Awaits resume through Promise.prototype.then only because the bundles are built with async functions
// lowered to generators (scripts/lowered-async.mjs); a native await resumes inside V8, out of reach.

// Each AsyncLocalStorage's store, keyed by the instance. A context is never changed once made, so a
// callback captures one by keeping a reference.
export type AsyncContext = ReadonlyMap<object, unknown>;

let current: AsyncContext = new Map();

export const currentContext = (): AsyncContext => current;

// The context of the code running now and of what it schedules, until whatever called it restores its
// own on return: AsyncLocalStorage.enterWith.
export const enterContext = (context: AsyncContext): void => {
    current = context;
};

export const runInContext = <R>(context: AsyncContext, callback: () => R): R => {
    const previous = current;
    current = context;
    try{
        return callback();
    }finally{
        current = previous;
    }
};

// callback, run in the context current now whenever it is called.
export const bindToContext = <A extends unknown[], R>(callback: (...args: A) => R, context = current): (...args: A) => R =>
    function(this: unknown, ...args: A): R {
        const previous = current;
        current = context;
        try{
            return callback.apply(this, args);
        }finally{
            current = previous;
        }
    };

// A promise's callbacks take one argument and no receiver: the narrow wrapper of the hottest path.
const reaction = (callback: (value: unknown) => unknown, context: AsyncContext) => (value: unknown): unknown => {
    const previous = current;
    current = context;
    try{
        return callback(value);
    }finally{
        current = previous;
    }
};

// catch() and finally() call then(), as the language defines them, and so does every await of the
// lowered bundles.
const carryThroughPromises = (): void => {
    const then = Promise.prototype.then as (this: Promise<unknown>, onFulfilled?: unknown, onRejected?: unknown) => Promise<unknown>;
    Object.defineProperty(Promise.prototype, 'then', {
        configurable: true,
        writable: true,
        value: {
            then(this: Promise<unknown>, onFulfilled?: unknown, onRejected?: unknown): Promise<unknown> {
                const context = current;
                return then.call(
                    this,
                    typeof onFulfilled === 'function' ? reaction(onFulfilled as (value: unknown) => unknown, context) : onFulfilled,
                    typeof onRejected === 'function' ? reaction(onRejected as (value: unknown) => unknown, context) : onRejected
                );
            }
        }.then
    });
};

const carryThroughMicrotasks = (): void => {
    const queue = globalThis.queueMicrotask;
    globalThis.queueMicrotask = {
        queueMicrotask(callback: VoidFunction): void {
            queue(typeof callback === 'function' ? bindToContext(callback) : callback);
        }
    }.queueMicrotask;
};

type Listener = EventListenerOrEventListenerObject;

const phaseOf = (type: string, options?: boolean | EventListenerOptions): string =>
    `${typeof options === 'boolean' ? options : Boolean(options?.capture)} ${type}`;

// An event's listener runs in the context it was added in, as the callbacks of Node's resources run in
// the context the resource was made in: the platform builds its sockets, requests and processes on
// message ports and workers, and adds their listeners as it makes them. What each listener was added
// to a target as is kept with the target, so that adding it again adds nothing and removing it
// removes what was added, as for any listener.
const carryThroughListeners = (): void => {
    const { addEventListener: add, removeEventListener: remove } = EventTarget.prototype;
    const added = new WeakMap<EventTarget, Map<string, Map<Listener, EventListener>>>();

    const listenersOf = (target: EventTarget, phase: string): Map<Listener, EventListener> => {
        let phases = added.get(target);
        if(!phases){
            phases = new Map();
            added.set(target, phases);
        }
        let listeners = phases.get(phase);
        if(!listeners){
            listeners = new Map();
            phases.set(phase, listeners);
        }
        return listeners;
    };

    EventTarget.prototype.addEventListener = {
        addEventListener(this: EventTarget, type: string, listener: Listener | null, options?: boolean | AddEventListenerOptions): void {
            const signal = typeof options === 'object' ? options.signal : undefined;
            if(!listener || signal?.aborted){
                add.call(this, type, listener, options);
                return;
            }
            const listeners = listenersOf(this, phaseOf(String(type), options));
            let wrapper = listeners.get(listener);
            if(!wrapper){
                const context = current;
                const once = typeof options === 'object' && options.once === true;
                const forget = (): void => {
                    if(listeners.get(listener) === wrapper){
                        listeners.delete(listener);
                    }
                };
                wrapper = function(this: EventTarget, event: Event): unknown {
                    if(once){
                        forget();
                    }
                    const previous = current;
                    current = context;
                    try{
                        return typeof listener === 'function' ? listener.call(this, event) : listener.handleEvent(event);
                    }finally{
                        current = previous;
                    }
                };
                listeners.set(listener, wrapper);
                if(signal){
                    add.call(signal, 'abort', forget, { once: true });
                }
            }
            add.call(this, type, wrapper, options);
        }
    }.addEventListener;

    EventTarget.prototype.removeEventListener = {
        removeEventListener(this: EventTarget, type: string, listener: Listener | null, options?: boolean | EventListenerOptions): void {
            const listeners = listener ? added.get(this)?.get(phaseOf(String(type), options)) : undefined;
            const wrapper = listener ? listeners?.get(listener) : undefined;
            if(wrapper){
                listeners!.delete(listener!);
            }
            remove.call(this, type, wrapper ?? listener, options);
        }
    }.removeEventListener;
};

// The same for event handler properties (port.onmessage = ...), on every interface the worker has.
const carryThroughHandlers = (): void => {
    const handlers = new WeakMap<object, unknown>();
    for(const name of Object.getOwnPropertyNames(globalThis)){
        const constructor = Object.getOwnPropertyDescriptor(globalThis, name)?.value as unknown;
        if(typeof constructor !== 'function' || !(constructor.prototype instanceof EventTarget)){
            continue;
        }
        const prototype = constructor.prototype as object;
        for(const [property, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(prototype))){
            const { get, set } = descriptor;
            if(!property.startsWith('on') || !get || !set){
                continue;
            }
            Object.defineProperty(prototype, property, {
                ...descriptor,
                get(this: EventTarget): unknown {
                    const handler = get.call(this) as object | null;
                    return handler && handlers.has(handler) ? handlers.get(handler) : handler;
                },
                set(this: EventTarget, handler: unknown): void {
                    if(typeof handler !== 'function'){
                        set.call(this, handler);
                        return;
                    }
                    const wrapper = bindToContext(handler as (...args: unknown[]) => unknown);
                    handlers.set(wrapper, handler);
                    set.call(this, wrapper);
                }
            });
        }
    }
};

// Timers carry it in ./timers, which are the worker's globals.
export const installAsyncContext = (): void => {
    carryThroughPromises();
    carryThroughMicrotasks();
    carryThroughListeners();
    carryThroughHandlers();
};
