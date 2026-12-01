/// <reference types="vite/client" />
import '@shared/persistence/utc-timestamps';

import { readable } from '@pollium/readable/app/readable';
import { dropRetiredTables } from '@core/bootstrap/drop-retired-tables';
import { renameLegacyModelObjects } from '@core/bootstrap/rename-legacy-model-objects';
import { retireTeamRoles } from '@core/bootstrap/retire-team-roles';
import { registerHttpPlugins } from '@core/bootstrap/http-plugins';
import { authenticate, signTestToken } from '@modules/auth/guards/authenticate';
import { mapError } from '@shared/errors/map-error';
import { ENTITY_ID_PATTERN } from '@shared/persistence/entity-id';
import { readNumberEnv } from '@shared/utilities/env';
import type Application from '@pollium/readable/app/Application';
import type { FastifyInstance } from 'fastify';
import type { DataSource } from 'typeorm';

// What only a running server adds to the app: the upgrade routing, the daemon link and the runners.
export interface AppRuntime {
    plugins?: (app: FastifyInstance) => Promise<void>;
    afterDatabase?: (dataSource: DataSource) => Promise<void>;
}

const KEEP_ALIVE_TIMEOUT = readNumberEnv('SERVER_KEEP_ALIVE_TIMEOUT', 1_800_000);
const REQUEST_TIMEOUT = readNumberEnv('SERVER_TIMEOUT', 0);

// A cluster object's signed URL carries its JWT as a path segment, far longer than Fastify's 100.
const MAX_PARAM_LENGTH = 16_384;

export const createApp = (runtime: AppRuntime = {}): Application => readable({
    modules: import.meta.glob([
        './modules/*/controllers/*.ts',
        './modules/*/models/*.ts',
        './modules/*/events/*.ts',
        './modules/*/gateways/*.ts',
        '!./modules/*/events/*.d.ts',
        './shared/persistence/models/*.ts'
    ], { eager: true }),
    folders: ['modules', 'shared'],
    ids: ENTITY_ID_PATTERN,
    authenticate,
    signTestToken,
    mapError,
    exposedHeaders: ['ETag', 'Last-Modified', 'Content-Length', 'Cache-Control', 'Pragma', 'Expires'],
    fastify: {
        // The first hop in front (nginx, the desktop's proxy) says who the client is, as before.
        trustProxy: (_address: string, hop: number) => hop < 1,
        keepAliveTimeout: KEEP_ALIVE_TIMEOUT,
        connectionTimeout: REQUEST_TIMEOUT,
        requestTimeout: REQUEST_TIMEOUT,
        http: {
            headersTimeout: readNumberEnv('SERVER_HEADERS_TIMEOUT', KEEP_ALIVE_TIMEOUT),
            requestTimeout: REQUEST_TIMEOUT
        },
        routerOptions: {
            ignoreTrailingSlash: true,
            maxParamLength: MAX_PARAM_LENGTH
        }
    },
    database: {
        // TypeORM 1.x throws on null or undefined in a where; 0.3 dropped the condition. The queries were
        // written for 0.3, so they keep its behaviour until each one is checked.
        invalidWhereValuesBehavior: {
            null: 'ignore',
            undefined: 'ignore'
        },
        applicationName: 'volt',
        poolSize: 100
    },
    plugins: async (app) => {
        await registerHttpPlugins(app);
        await runtime.plugins?.(app);
    },
    // Data the schema left behind is rewritten once synchronize has run: role ids into role keys
    // (before team_roles goes), and the artifact rows that still name zstd models.
    afterDatabase: async (dataSource) => {
        await retireTeamRoles(dataSource);
        await dropRetiredTables(dataSource);
        await renameLegacyModelObjects(dataSource);
        await runtime.afterDatabase?.(dataSource);
    }
});
