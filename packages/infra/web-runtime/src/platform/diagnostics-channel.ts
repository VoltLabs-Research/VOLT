// Node's `diagnostics_channel`: named channels that publish to their subscribers, and the tracing
// channels built on them. Fastify publishes its request lifecycle here; with no subscriber every
// publish is a no-op, as in Node.
type Subscriber = (message: unknown, name: string | symbol) => void;
type Transform = (message: unknown) => unknown;

interface Store {
    run<R>(store: unknown, callback: () => R): R;
}

class Channel {
    private subscribers: Subscriber[] = [];
    private readonly stores = new Map<Store, Transform | undefined>();

    constructor(readonly name: string | symbol){}

    get hasSubscribers(): boolean {
        return this.subscribers.length > 0 || this.stores.size > 0;
    }

    subscribe(subscriber: Subscriber): void {
        this.subscribers = [...this.subscribers, subscriber];
    }

    unsubscribe(subscriber: Subscriber): boolean {
        const index = this.subscribers.indexOf(subscriber);
        if(index === -1){
            return false;
        }
        this.subscribers = this.subscribers.filter((_, at) => at !== index);
        return true;
    }

    publish(message: unknown): void {
        for(const subscriber of this.subscribers){
            try{
                subscriber(message, this.name);
            }catch(error){
                // Node reports a subscriber's error without stopping the publisher.
                queueMicrotask(() => {
                    throw error;
                });
            }
        }
    }

    bindStore(store: Store, transform?: Transform): void {
        this.stores.set(store, transform);
    }

    unbindStore(store: Store): boolean {
        return this.stores.delete(store);
    }

    runStores<R>(message: unknown, callback: (...args: unknown[]) => R, thisArg?: unknown, ...args: unknown[]): R {
        let run = (): R => {
            this.publish(message);
            return callback.apply(thisArg, args);
        };
        for(const [store, transform] of this.stores){
            const next = run;
            run = () => store.run(transform ? transform(message) : message, next);
        }
        return run();
    }
}

const channels = new Map<string | symbol, Channel>();

export const channel = (name: string | symbol): Channel => {
    let existing = channels.get(name);
    if(!existing){
        existing = new Channel(name);
        channels.set(name, existing);
    }
    return existing;
};

export const hasSubscribers = (name: string | symbol): boolean => channels.get(name)?.hasSubscribers ?? false;

export const subscribe = (name: string | symbol, subscriber: Subscriber): void => channel(name).subscribe(subscriber);

export const unsubscribe = (name: string | symbol, subscriber: Subscriber): boolean => channel(name).unsubscribe(subscriber);

type TraceContext = Record<string, unknown>;

class TracingChannel {
    readonly start: Channel;
    readonly end: Channel;
    readonly asyncStart: Channel;
    readonly asyncEnd: Channel;
    readonly error: Channel;

    constructor(name: string){
        this.start = channel(`tracing:${name}:start`);
        this.end = channel(`tracing:${name}:end`);
        this.asyncStart = channel(`tracing:${name}:asyncStart`);
        this.asyncEnd = channel(`tracing:${name}:asyncEnd`);
        this.error = channel(`tracing:${name}:error`);
    }

    get hasSubscribers(): boolean {
        return [this.start, this.end, this.asyncStart, this.asyncEnd, this.error].some((each) => each.hasSubscribers);
    }

    traceSync<R>(fn: (...args: unknown[]) => R, context: TraceContext = {}, thisArg?: unknown, ...args: unknown[]): R {
        if(!this.hasSubscribers){
            return fn.apply(thisArg, args);
        }
        return this.start.runStores(context, () => {
            try{
                const result = fn.apply(thisArg, args);
                context.result = result;
                return result;
            }catch(error){
                context.error = error;
                this.error.publish(context);
                throw error;
            }finally{
                this.end.publish(context);
            }
        });
    }

    tracePromise<R>(fn: (...args: unknown[]) => Promise<R>, context: TraceContext = {}, thisArg?: unknown, ...args: unknown[]): Promise<R> {
        if(!this.hasSubscribers){
            return fn.apply(thisArg, args);
        }
        return this.start.runStores(context, () => {
            try{
                return Promise.resolve(fn.apply(thisArg, args)).then((result) => {
                    context.result = result;
                    this.asyncStart.publish(context);
                    this.asyncEnd.publish(context);
                    return result;
                }, (error: unknown) => {
                    context.error = error;
                    this.error.publish(context);
                    this.asyncStart.publish(context);
                    this.asyncEnd.publish(context);
                    throw error;
                });
            }catch(error){
                context.error = error;
                this.error.publish(context);
                throw error;
            }finally{
                this.end.publish(context);
            }
        });
    }

    traceCallback<R>(fn: (...args: unknown[]) => R, position = -1, context: TraceContext = {}, thisArg?: unknown, ...args: unknown[]): R {
        if(!this.hasSubscribers){
            return fn.apply(thisArg, args);
        }
        const at = position < 0 ? args.length + position : position;
        const callback = args[at] as (error: unknown, result: unknown) => unknown;
        args[at] = (error: unknown, result: unknown) => {
            if(error){
                context.error = error;
                this.error.publish(context);
            }else{
                context.result = result;
            }
            return this.asyncStart.runStores(context, () => {
                try{
                    return callback(error, result);
                }finally{
                    this.asyncEnd.publish(context);
                }
            });
        };
        return this.traceSync(fn, context, thisArg, ...args);
    }

    subscribe(handlers: Partial<Record<'start' | 'end' | 'asyncStart' | 'asyncEnd' | 'error', Subscriber>>): void {
        for(const [event, handler] of Object.entries(handlers)){
            this[event as keyof typeof handlers].subscribe(handler);
        }
    }

    unsubscribe(handlers: Partial<Record<'start' | 'end' | 'asyncStart' | 'asyncEnd' | 'error', Subscriber>>): boolean {
        let done = true;
        for(const [event, handler] of Object.entries(handlers)){
            done = this[event as keyof typeof handlers].unsubscribe(handler) && done;
        }
        return done;
    }
}

export const tracingChannel = (name: string): TracingChannel => new TracingChannel(name);

export { Channel };

export default { channel, hasSubscribers, subscribe, unsubscribe, tracingChannel, Channel };
