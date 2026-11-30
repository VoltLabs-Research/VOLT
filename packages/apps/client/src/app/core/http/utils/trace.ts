const HOTSPOT_WARN_THRESHOLD_MS = 1_000;

let clientTraceId: string | null = null;

// One id for the life of the page, sent with every call and socket so the server's logs tie them together.
export const getClientTraceId = (): string => {
    clientTraceId ??= `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    return clientTraceId;
};

export const createSocketTraceAuth = (): Record<string, string> => {
    return { traceId: getClientTraceId() };
};

export const logInstrumentation = (
    label: string,
    durationMs: number,
    metadata?: Record<string, unknown>,
    warn = false
): void => {
    const shouldDebugLog = import.meta.env.DEV && import.meta.env.VITE_ENABLE_DEBUG_LOGS === 'true';

    if (!warn && !shouldDebugLog) {
        return;
    }

    const logger = warn ? console.warn : console.debug;
    logger(`[client] ${label} ${Math.round(durationMs)}ms`, metadata ?? {});
};

export const reportHotspotDuration = (
    label: string,
    startedAt: number,
    metadata?: Record<string, unknown>
): void => {
    const durationMs = performance.now() - startedAt;
    logInstrumentation(label, durationMs, metadata, durationMs >= HOTSPOT_WARN_THRESHOLD_MS);
};
