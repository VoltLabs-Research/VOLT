import './core/config/env';

import { listen } from '@pollium/readable/app/Application';
import { serverRuntime } from '@core/bootstrap/server-runtime';
import logger from '@shared/logger';
import { createApp } from './app';

process.on('unhandledRejection', (reason: unknown) => {
    const message = reason instanceof Error ? reason.stack || reason.message : String(reason);
    logger.error(`@server: unhandled rejection: ${message}`);
});

process.on('uncaughtException', (error: Error) => {
    logger.error(`@server: uncaught exception: ${error.stack || error.message}`);
});

listen(createApp(serverRuntime()));
