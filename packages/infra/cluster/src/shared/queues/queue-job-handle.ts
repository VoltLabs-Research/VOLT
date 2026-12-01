export class DeferJobError extends Error {
    constructor(message = 'Job deferred') {
        super(message);
        this.name = 'DeferJobError';
    }
}

export interface QueueJobHandle<TPayload> {
    id: string;
    name: string;
    data: TPayload;
    moveToDelayed(untilEpochMs: number): Promise<void>;
}

interface QueueJobHandleContext<TPayload> {
    id: string;
    queue: string;
    payload: TPayload;
    onDefer: (runAt: Date) => Promise<void>;
}

export const createQueueJobHandle = <TPayload>(
    context: QueueJobHandleContext<TPayload>
): QueueJobHandle<TPayload> => ({
    id: context.id,
    name: context.queue,
    data: context.payload,
    moveToDelayed: (untilEpochMs) => context.onDefer(new Date(untilEpochMs))
});
