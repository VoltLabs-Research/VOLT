import Application from '@pollium/readable/app/Application';
import type { LogLevel } from '@pollium/readable/app/logger';
import type { FastifyReply } from 'fastify';
import type { AddressInfo } from 'node:net';
import { singleton } from '@shared/utilities/singleton';
import { getConfig, type DaemonConfig } from '@core/config/daemon';
import { getFilesystemObjectStore, type FilesystemObjectStore } from '@shared/storage/FilesystemObjectStore';
import type { MissingObjectResolver, ObjectGatewaySecurity } from '@shared/contracts/types/object-gateway';
import { createObjectGatewayHttp } from '@shared/http/object-gateway-http';
import { logger } from '@shared/logger';
import { ObjectGatewayErrors } from '@volt/contracts/modules/cluster/daemon-errors';
import {
    TEAM_CLUSTER_OBJECT_GATEWAY_BASE_PATH,
    TEAM_CLUSTER_OBJECT_GATEWAY_EXPOSURE_ID,
    TEAM_CLUSTER_OBJECT_GATEWAY_EXPOSURE_NAME,
    TEAM_CLUSTER_SERVICE_EXPOSURE,
    verifyTeamClusterDirectAccessToken,
    type TeamClusterServiceExposure
} from '@voltstack/daemon-cluster-client';

const LOOPBACK_HOST = '127.0.0.1';
const KEEP_ALIVE_TIMEOUT_MS = 120_000;
const HEADERS_TIMEOUT_MS = KEEP_ALIVE_TIMEOUT_MS + 10_000;
const READABLE_LOG_LEVELS = new Set<string>(['debug', 'info', 'warn', 'error', 'silent']);

const readableLogLevel = (): LogLevel => {
    const level = process.env.LOG_LEVEL?.trim().toLowerCase() ?? 'info';
    return (READABLE_LOG_LEVELS.has(level) ? level : 'info') as LogLevel;
};

// The HTTP server the daemon's objects are read and written through, by the server and by other
// daemons of the team, each with a short-lived direct access token signed with this daemon's password.
export class ObjectGatewayServer {
    private application: Application | null = null;
    private exposure: TeamClusterServiceExposure | null = null;
    private missingObjects: MissingObjectResolver | null = null;

    constructor(
        private readonly config: Pick<DaemonConfig, 'port' | 'host' | 'teamClusterId' | 'teamId' | 'objectGatewayPublicBaseUrl'>,
        private readonly objectStore: FilesystemObjectStore,
        private readonly security: ObjectGatewaySecurity = {}
    ) {}

    /**
     * Lets reads and deletes of a missing object first ask whether it can be brought into existence.
     * Set before start(): the routes are built with the resolver they are given.
     */
    resolveMissingObjectsWith(resolver: MissingObjectResolver): void {
        this.missingObjects = resolver;
    }

    async start(): Promise<void> {
        if (this.application) return;

        const { Controller, authorize } = createObjectGatewayHttp({
            objectStore: this.objectStore,
            teamClusterId: this.config.teamClusterId,
            security: this.security,
            missingObjects: this.missingObjects
        });

        // Built without readable(), it configures the process with no Redis (rate limits stay in the
        // process), no sessions and no storage.
        const application = new Application({
            name: 'volt-cluster-daemon',
            port: this.config.port,
            host: this.config.host,
            corsOrigins: [],
            log: {
 level: readableLogLevel(), pretty: process.env.NODE_ENV !== 'production' 
},
            fastify: {
                keepAliveTimeout: KEEP_ALIVE_TIMEOUT_MS,
                // Uploads are streamed for as long as they take; only a stalled request line is cut.
                http: {
 headersTimeout: HEADERS_TIMEOUT_MS, requestTimeout: 0 
},
                // A path Fastify cannot decode never reaches a route.
                frameworkErrors: (error, _req, reply) => {
                    const answer = error.code === 'FST_ERR_BAD_URL' ? ObjectGatewayErrors.InvalidPathEncoding() : error;
                    void (reply as FastifyReply).status(answer.statusCode ?? 400).send({ error: answer.message });
                }
            },
            // Readable answers a route nobody serves; under the gateway's path the caller is signed in
            // first, so a stranger learns nothing of its API, and told in the gateway's own code.
            plugins: async (app) => {
                await app.register(async (gateway) => {
                    gateway.setNotFoundHandler(async (req, reply) => {
                        await authorize(req, reply);
                        throw ObjectGatewayErrors.RouteNotFound();
                    });
                }, { prefix: TEAM_CLUSTER_OBJECT_GATEWAY_BASE_PATH });
            },
            discover: async () => ({
                controllers: [{
 prefix: '', Controller 
}],
                entities: [],
                events: [],
                queues: [],
                gateways: [],
                tools: []
            })
        });

        const app = await application.build({ queues: false });
        await app.listen({
 port: this.config.port, host: this.config.host 
});
        this.application = application;

        const address = app.server.address() as AddressInfo | null;
        if (!address || typeof address === 'string') {
            throw new Error('Object gateway server did not expose a TCP address');
        }

        const isWildcardHost = address.address === '0.0.0.0' || address.address === '::' || address.address === '[::]';
        this.exposure = {
            id: TEAM_CLUSTER_OBJECT_GATEWAY_EXPOSURE_ID,
            teamClusterId: this.config.teamClusterId,
            teamId: this.config.teamId ?? this.config.teamClusterId,
            sourceKind: TEAM_CLUSTER_SERVICE_EXPOSURE.SourceKind.Daemon,
            exposureName: TEAM_CLUSTER_OBJECT_GATEWAY_EXPOSURE_NAME,
            accessModes: [TEAM_CLUSTER_SERVICE_EXPOSURE.AccessMode.Http],
            targetHost: isWildcardHost ? LOOPBACK_HOST : address.address,
            targetPort: address.port,
            status: TEAM_CLUSTER_SERVICE_EXPOSURE.Status.Active,
            labels: {
                'volt.exposure.api-version': 'v1',
                'volt.exposure.service': TEAM_CLUSTER_OBJECT_GATEWAY_EXPOSURE_NAME,
                'volt.exposure.source-kind': TEAM_CLUSTER_SERVICE_EXPOSURE.SourceKind.Daemon,
                ...(this.config.objectGatewayPublicBaseUrl
                    ? { 'volt.exposure.base-url': this.config.objectGatewayPublicBaseUrl }
                    : {})
            }
        };

        logger.info(`Started daemon object gateway for teamClusterId=${this.config.teamClusterId}, host=${address.address}, port=${address.port}`);
    }

    async stop(): Promise<void> {
        const application = this.application;
        if (!application) return;

        this.application = null;
        this.exposure = null;
        await application.stop();
    }

    getExposure(): TeamClusterServiceExposure {
        if (this.exposure === null) {
            throw new Error('Object gateway server is not listening');
        }

        return this.exposure;
    }
}

export const getObjectGatewayServer = singleton((): ObjectGatewayServer => {
    const config = getConfig();
    return new ObjectGatewayServer(config, getFilesystemObjectStore(), {
        verifyDirectAccessToken: (token) => verifyTeamClusterDirectAccessToken(token, config.daemonPassword)
    });
});
