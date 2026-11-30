import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { STATIC_ROOT } from '@core/config/paths';
import { recordSecretKeyUsage } from '@modules/auth/guards/authenticate';
import { collectAllowedClientOrigins } from '@shared/utilities/client-origins';
import { NOTEBOOK_MEDIA_TYPE } from '@volt/contracts/modules/scripting/domain';
import type { FastifyInstance } from 'fastify';

const MIB = 1024 * 1024;

// The largest file any route takes (a plugin archive); each route caps its own below it.
const MULTIPART_FILE_LIMIT = 100 * MIB;

// A notebook's document carries the images its outputs hold, far past the JSON limit of other bodies.
const NOTEBOOK_BODY_LIMIT = 64 * MIB;

const publicClientHost = (): string | null =>
    collectAllowedClientOrigins([process.env.CLIENT_HOST])[0]
    ?? collectAllowedClientOrigins([process.env.CLIENT_DEV_HOST])[0]
    ?? null;

export const registerHttpPlugins = async (app: FastifyInstance): Promise<void> => {
    await app.register(helmet, {
        contentSecurityPolicy: {
            directives: {
                upgradeInsecureRequests: null
            }
        }
    });
    await app.register(multipart, {
        limits: {
            fileSize: MULTIPART_FILE_LIMIT
        }
    });

    app.addContentTypeParser(
        NOTEBOOK_MEDIA_TYPE,
        {
            parseAs: 'string',
            bodyLimit: NOTEBOOK_BODY_LIMIT
        },
        app.getDefaultJsonParser('error', 'ignore')
    );

    app.addHook('onResponse', async (req, reply) => {
        recordSecretKeyUsage(req, reply);
    });

    // The desktop app, the local stack and the web app's /connect page probe it, and read the client's
    // public origin from it; it stays outside the { data } envelope they never expected.
    app.head('/healthz', async (_req, reply) => reply.status(204).send());
    app.get('/healthz', async () => ({
        status: 'ok',
        clientHost: publicClientHost()
    }));

    await app.register(fastifyStatic, {
        root: STATIC_ROOT,
        wildcard: true
    });
};
