export type JobLifecycleStatus = 'started' | 'completed';

interface JobLifecycleHandlers {
    reportStatus: (status: JobLifecycleStatus) => void;
    // Runs however the operation ends.
    cleanup?: () => Promise<void> | void;
}

// Reports that a job started and that it completed. That it failed is its queue's to report
// (QueueService.handleFailures): an attempt that throws may be retried, and a job may fail without
// any worker left to report it.
export const withJobLifecycle = async <T>(
    handlers: JobLifecycleHandlers,
    operation: () => Promise<T>
): Promise<T> => {
    try {
        handlers.reportStatus('started');

        const result = await operation();

        handlers.reportStatus('completed');
        return result;
    } finally {
        await handlers.cleanup?.();
    }
};
