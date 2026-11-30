import { createTraceLogContext, extractDaemonTraceContext } from '@shared/observability/daemon-instrumentation';
import { logger } from '@shared/logger';
import { RuntimeError } from '@pollium/readable-contracts/errors';
import type {
    ReverseChannelCommandExecutor,
    ReverseChannelCommandPayloadView
} from '@shared/contracts/channel/reverse-channel-messaging';
import type { ReverseChannelHandler } from '@voltstack/daemon-cluster-client';

export const createReverseChannelCommandHandler = (
    commandName: string,
    execute: ReverseChannelCommandExecutor
): ReverseChannelHandler => ({
    handle: async (payload) => {
        try {
            return await execute(payload as object | undefined);
        } catch (error) {
            if (error instanceof RuntimeError) {
                logger.warn({
 command: commandName, error: error.message 
}, 'Daemon command rejected');
                return {
 status: error.statusCode, error: error.message 
};
            }

            const commandPayloadView = payload as ReverseChannelCommandPayloadView | undefined;
            const unhandledError = error instanceof Error
                ? error
                : new Error('An unexpected error occurred');
            logger.error(
                {
                    command: commandName,
                    message: unhandledError.message,
                    stack: unhandledError.stack,
                    requestId: commandPayloadView?.requestId,
                    ...createTraceLogContext(extractDaemonTraceContext(commandPayloadView))
                },
                'Daemon command failed with unhandled exception'
            );
            return {
 status: 500, error: 'Server::Internal' 
};
        }
    }
});
