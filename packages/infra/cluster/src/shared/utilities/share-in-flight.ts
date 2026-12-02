// Callers asking for the same key while a run is pending share that run instead of starting another.
export const shareInFlight = <T>(
    pending: Map<string, Promise<T>>,
    key: string,
    run: () => Promise<T>
): Promise<T> => {
    const existing = pending.get(key);
    if (existing) return existing;

    const next = run().finally(() => {
        // A caller may have dropped this run and started another under the same key meanwhile.
        if (pending.get(key) === next) pending.delete(key);
    });
    pending.set(key, next);
    return next;
};
