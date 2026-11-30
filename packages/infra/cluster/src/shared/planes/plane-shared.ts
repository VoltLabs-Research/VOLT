import { DaemonLink, type TeamClusterDaemonSocketChannel } from '@voltstack/daemon-cluster-client';
import { logger } from '@shared/logger';

// Frames a plane holds while it reconnects; past it they are dropped.
const PLANE_QUEUE_LIMIT = 8192;

export const sendToParent = (message: object): void => {
    process.send?.(message);
};

export const registerSignalHandlers = (stop: () => void): void => {
    const shutdown = (): void => {
        stop();
        process.exit(0);
    };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
    process.once('disconnect', shutdown);
};

interface PlaneLinkConfig {
    voltCloudUrl: string;
    teamClusterId: string;
    daemonPassword: string;
}

interface PlaneLinkHandlers {
    onRegistered?: () => void;
    onLost?: (reason: string) => void;
}

// One plane's link to the server's daemon gateway. With notifyParent, the daemon process hears
// when it is bound (`connected`), lost (`disconnected`) or refused for good (`refused`).
export const connectPlaneLink = (
    config: PlaneLinkConfig,
    plane: { channel: TeamClusterDaemonSocketChannel; label: string; notifyParent?: boolean },
    handlers: PlaneLinkHandlers = {}
): DaemonLink => {
    const link = new DaemonLink({
        serverUrl: config.voltCloudUrl,
        teamClusterId: config.teamClusterId,
        daemonPassword: config.daemonPassword,
        plane: plane.channel,
        queueLimit: PLANE_QUEUE_LIMIT
    });

    link.onRegistered(() => {
        logger.info(`${plane.label} connected to VoltCloud`);
        if (plane.notifyParent) sendToParent({ type: 'connected' });
        handlers.onRegistered?.();
    });

    link.onLost((reason) => {
        logger.warn(`${plane.label} disconnected (${reason})`);
        handlers.onLost?.(reason);
        if (plane.notifyParent) sendToParent({
 type: 'disconnected', reason 
});
    });

    link.onRefused((code) => {
        logger.error(`${plane.label} refused by VoltCloud: ${code}`);
        if (plane.notifyParent) sendToParent({
 type: 'refused', message: code 
});
    });

    link.onError((code) => {
        logger.warn(`${plane.label} error from VoltCloud: ${code}`);
        if (plane.notifyParent) sendToParent({
 type: 'error', message: code 
});
    });

    return link;
};
