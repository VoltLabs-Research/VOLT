import { errorMessage } from '@shared/utilities/error-message';
import http from 'node:http';
import https from 'node:https';

import { loadConfig } from '@core/config/daemon';
import { logger } from '@shared/logger';
import { MetricsService } from '@modules/system/services/MetricsService';
import { probeContainerRuntime } from '@shared/runtime/docker-client';
import { currentPlatformTag } from '@shared/utilities/platform-tag';
import { connectPlaneLink, registerSignalHandlers } from '@shared/planes/plane-shared';
import type {
    DaemonLink,
    TeamClusterDaemonRuntimeConfig,
    TeamClusterDaemonHeartbeatCommand
} from '@voltstack/daemon-cluster-client';
import { TEAM_CLUSTER_DAEMON_SOCKET_CHANNEL } from '@voltstack/daemon-cluster-client';

interface RuntimeConfigMessage {
    type: 'runtime-config';
    runtimeConfig: TeamClusterDaemonRuntimeConfig | null;
}

const HEARTBEAT_CHANNEL = TEAM_CLUSTER_DAEMON_SOCKET_CHANNEL.Heartbeat;
const VOLT_HEALTHCHECK_PATH = '/healthz';

const config = loadConfig();
const metricsService = new MetricsService();

let link: DaemonLink | null = null;
let runtimeConfig: TeamClusterDaemonRuntimeConfig | null = null;
let heartbeatTimer: ReturnType<typeof setTimeout> | null = null;
let latencyProbeTimer: ReturnType<typeof setInterval> | null = null;
let lastCloudLatencyMs: number | null = null;

const clearHeartbeatTimer = (): void => {
    if (!heartbeatTimer) return;
    clearTimeout(heartbeatTimer);
    heartbeatTimer = null;
};

const scheduleHeartbeat = (immediate = false): void => {
    clearHeartbeatTimer();
    const delay = immediate ? 0 : config.heartbeatIntervalMs;
    heartbeatTimer = setTimeout(() => {
        sendHeartbeat()
            .catch((error) => {
                logger.warn(`Heartbeat plane failed: ${errorMessage(error)}`);
            })
            .finally(() => {
                if (link?.registered) {
                    scheduleHeartbeat(false);
                }
            });
    }, delay);
    heartbeatTimer.unref();
};

const emitHeartbeatEvent = (payload: TeamClusterDaemonHeartbeatCommand): void => {
    if (!link?.registered) {
        throw new Error('Heartbeat link is not connected or not registered');
    }

    link.send({
        type: 'event',
        event: {
            ...payload,
            type: 'runtime-heartbeat'
        }
    });
};

const sendHeartbeat = async (): Promise<void> => {
    const metrics = await metricsService.collectSnapshot({ cloudLatencyMs: lastCloudLatencyMs });

    emitHeartbeatEvent({
        teamClusterId: config.teamClusterId,
        daemonPassword: config.daemonPassword,
        runtime: runtimeConfig,
        metrics,
        hostCapabilities: {
            containerRuntime: await probeContainerRuntime(),
            platform: currentPlatformTag()
        }
    });
};

const probeCloudLatency = async (): Promise<void> => {
    const targetUrl = new URL(config.voltCloudUrl);
    const basePath = targetUrl.pathname === '/'
        ? ''
        : targetUrl.pathname.replace(/\/+$/g, '');
    const transport = targetUrl.protocol === 'https:' ? https : http;
    const startedAt = Date.now();

    await new Promise<void>((resolve) => {
        const request = transport.request({
            method: 'HEAD',
            protocol: targetUrl.protocol,
            hostname: targetUrl.hostname,
            port: targetUrl.port ? Number(targetUrl.port) : undefined,
            path: `${basePath}${VOLT_HEALTHCHECK_PATH}${targetUrl.search}`,
            timeout: 5_000
        }, (response) => {
            response.resume();
            response.once('end', () => {
                lastCloudLatencyMs = Date.now() - startedAt;
                resolve();
            });
        });

        request.once('timeout', () => {
            lastCloudLatencyMs = null;
            request.destroy(new Error('Cloud latency probe timed out'));
        });

        request.once('error', () => {
            lastCloudLatencyMs = null;
            resolve();
        });

        request.end();
    });
};

const startLatencyProbe = (): void => {
    if (latencyProbeTimer) return;

    void probeCloudLatency();
    latencyProbeTimer = setInterval(() => {
        void probeCloudLatency();
    }, config.metricsIntervalMs);
    latencyProbeTimer.unref();
};

const start = (): void => {
    link = connectPlaneLink(
        config,
        {
            channel: HEARTBEAT_CHANNEL,
            label: 'Heartbeat plane'
        },
        {
            onRegistered: () => scheduleHeartbeat(true),
            onLost: clearHeartbeatTimer
        }
    );

    startLatencyProbe();
};

const stop = (): void => {
    clearHeartbeatTimer();
    if (latencyProbeTimer) {
        clearInterval(latencyProbeTimer);
        latencyProbeTimer = null;
    }
    link?.close();
    link = null;
};

process.on('message', (message: RuntimeConfigMessage) => {
    if (!message || message.type !== 'runtime-config') return;
    runtimeConfig = message.runtimeConfig;
});

registerSignalHandlers(stop);

start();
