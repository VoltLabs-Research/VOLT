import { loadConfig } from '@core/config/daemon';
import { connectPlaneLink, sendToParent, registerSignalHandlers } from '@shared/planes/plane-shared';
import { logger } from '@shared/logger';
import type { DaemonLink, TeamClusterDaemonOutboundMessage, TeamClusterDaemonSocketChannel } from '@voltstack/daemon-cluster-client';

interface EmitMessage {
    type: 'emit-message';
    message: TeamClusterDaemonOutboundMessage;
}

const config = loadConfig();
const channel = (process.argv[2] || process.env.TEAM_CLUSTER_SOCKET_CHANNEL_PROCESS) as TeamClusterDaemonSocketChannel | undefined;
const label = process.argv[3] || process.env.TEAM_CLUSTER_SOCKET_CHANNEL_LABEL || channel || 'socket channel';

let link: DaemonLink | null = null;

const start = (activeChannel: TeamClusterDaemonSocketChannel): void => {
    link = connectPlaneLink(config, {
        channel: activeChannel,
        label,
        notifyParent: true
    });

    link.onMessage((message) => {
        sendToParent({
            type: 'message',
            message
        });
    });
};

const stop = (): void => {
    link?.close();
    link = null;
};

process.on('message', (message: EmitMessage) => {
    if (!message || message.type !== 'emit-message') return;
    // Held by the link while it reconnects, up to its queue limit.
    if (!link?.send(message.message)) {
        logger.warn(`${label} queue is full; dropping ${message.message.type}`);
    }
});

registerSignalHandlers(stop);

if (channel) {
    start(channel);
}
