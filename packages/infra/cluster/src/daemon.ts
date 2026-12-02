import { getDaemonLifecycle } from '@core/bootstrap/DaemonLifecycle';
import { logger } from '@shared/logger';

const describeError = (error: unknown): string =>
    error instanceof Error ? error.stack || error.message : String(error);

let shutdownPromise: Promise<void> | null = null;

const shutdown = (): void => {
    shutdownPromise ??= getDaemonLifecycle().stop();

    shutdownPromise
        .then(() => process.exit(0))
        .catch((error: unknown) => {
            logger.error(`@daemon: shutdown error: ${describeError(error)}`);
            process.exit(1);
        });
};

process.on('unhandledRejection', (reason: unknown) => {
    logger.error(`@daemon: unhandled rejection: ${describeError(reason)}`);
});

process.on('uncaughtException', (error: Error) => {
    logger.error(`@daemon: uncaught exception: ${describeError(error)}`);
    process.exit(1);
});

const startDaemon = async (): Promise<void> => {
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);

    await getDaemonLifecycle().start();
};

startDaemon().catch((error: unknown) => {
    logger.error(`@daemon: startup error: ${describeError(error)}`);
    process.exit(1);
});
