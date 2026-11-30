import BaseController, { Route, Status } from '@pollium/readable/http/Controller';
import { Body, Header, Param, Query, Req } from '@pollium/readable/http/params';
import { RawResponse } from '@pollium/readable/http/responses';
import { ErrorCodes } from '@core/constants/error-codes';
import teamClusterObjectStoreProxyService from '@modules/cluster/services/object-gateway/TeamClusterObjectStoreProxyService';
import {
    asObjectFailure,
    isPartialContent,
    objectContentType,
    objectHeaders,
    parseContentLength,
    rangeHeaders
} from '@modules/cluster/services/object-store/object-headers';
import {
    TEAM_CLUSTER_OBJECT_STORE_DAEMON_ID_HEADER,
    TEAM_CLUSTER_OBJECT_STORE_DAEMON_PASSWORD_HEADER,
    TEAM_CLUSTER_OBJECT_STORE_METADATA_HEADER_PREFIX,
    TEAM_CLUSTER_OBJECT_STORE_PROXY_BASE_PATH,
    TEAM_CLUSTER_OBJECT_STORE_SKIP_METADATA_HEADER
} from '@voltstack/daemon-cluster-client';
import type { FastifyRequest } from 'fastify';
import type { Readable } from 'node:stream';

const BUCKET_PATH = `${TEAM_CLUSTER_OBJECT_STORE_PROXY_BASE_PATH}/owners/:ownerClusterId/buckets/:bucket/objects`;
const OBJECT_PATH = `${BUCKET_PATH}/*`;

const route = <const Method extends 'GET' | 'HEAD' | 'PUT' | 'DELETE' | 'POST' | 'PATCH'>(method: Method, path: string) => ({
    method,
    path
});

const FAILURE_CODE = 'TeamCluster::ObjectStoreProxyFailed';

const trimmed = (value: string | undefined): string | undefined => value?.trim() || undefined;

const readMetadataHeaders = (req: FastifyRequest): Record<string, string> => {
    const metadata: Record<string, string> = {};

    for (const [headerName, headerValue] of Object.entries(req.headers)) {
        if (!headerName.startsWith(TEAM_CLUSTER_OBJECT_STORE_METADATA_HEADER_PREFIX) || headerValue === undefined) continue;

        metadata[headerName.slice(TEAM_CLUSTER_OBJECT_STORE_METADATA_HEADER_PREFIX.length)] = Array.isArray(headerValue)
            ? headerValue.join(', ')
            : headerValue;
    }

    return metadata;
};

const metadataHeaders = (metadata: Record<string, string>): Record<string, string> => Object.fromEntries(
    Object.entries(metadata).map(([key, value]) => [`${TEAM_CLUSTER_OBJECT_STORE_METADATA_HEADER_PREFIX}${key}`, value])
);

const methodNotAllowed = (allow: string): RawResponse => new RawResponse(
    JSON.stringify({ error: ErrorCodes.TEAM_CLUSTER_OBJECT_STORE_PROXY_METHOD_NOT_ALLOWED }),
    'application/json; charset=utf-8',
    405,
    { allow }
);

// A daemon reads and writes the objects another cluster of its team owns through here: its own id and
// password say who asks, and the owner must be of the same team.
export default class ClusterObjectStoreProxyController extends BaseController {
    async #authorize(ownerClusterId: string, daemonId: string | undefined, daemonPassword: string | undefined) {
        const credentials = teamClusterObjectStoreProxyService.requireRequesterCredentials(trimmed(daemonId), trimmed(daemonPassword));

        return teamClusterObjectStoreProxyService.authorizeOwner(credentials, ownerClusterId);
    }

    async #run<T>(work: () => Promise<T>): Promise<T> {
        try {
            return await work();
        } catch (error: unknown) {
            throw asObjectFailure(error, FAILURE_CODE);
        }
    }

    @Route(route('GET', BUCKET_PATH))
    list(
        @Param('ownerClusterId') ownerClusterId: string,
        @Param('bucket') bucket: string,
        @Header(TEAM_CLUSTER_OBJECT_STORE_DAEMON_ID_HEADER) daemonId: string | undefined,
        @Header(TEAM_CLUSTER_OBJECT_STORE_DAEMON_PASSWORD_HEADER) daemonPassword: string | undefined,
        @Query('prefix') prefix?: string,
        @Query('cursor') cursor?: string,
        @Query('limit') limit?: string
    ){
        return this.#run(async () => teamClusterObjectStoreProxyService.list(await this.#authorize(ownerClusterId, daemonId, daemonPassword), {
            bucket,
            prefix,
            cursor,
            limit: limit === undefined ? undefined : Number(limit)
        }));
    }

    @Route(route('DELETE', BUCKET_PATH))
    deletePrefix(
        @Param('ownerClusterId') ownerClusterId: string,
        @Param('bucket') bucket: string,
        @Header(TEAM_CLUSTER_OBJECT_STORE_DAEMON_ID_HEADER) daemonId: string | undefined,
        @Header(TEAM_CLUSTER_OBJECT_STORE_DAEMON_PASSWORD_HEADER) daemonPassword: string | undefined,
        @Query('prefix') prefix?: string
    ){
        return this.#run(async () => ({
            deletedCount: await teamClusterObjectStoreProxyService.deletePrefix(
                await this.#authorize(ownerClusterId, daemonId, daemonPassword),
                bucket,
                prefix ?? ''
            )
        }));
    }

    @Route(route('POST', BUCKET_PATH))
    postBucket() {
        return methodNotAllowed('GET, DELETE');
    }

    @Route(route('PATCH', BUCKET_PATH))
    patchBucket() {
        return methodNotAllowed('GET, DELETE');
    }

    @Route(route('HEAD', OBJECT_PATH))
    head(
        @Param('ownerClusterId') ownerClusterId: string,
        @Param('bucket') bucket: string,
        @Param('*') objectKey: string,
        @Header(TEAM_CLUSTER_OBJECT_STORE_DAEMON_ID_HEADER) daemonId: string | undefined,
        @Header(TEAM_CLUSTER_OBJECT_STORE_DAEMON_PASSWORD_HEADER) daemonPassword: string | undefined
    ){
        return this.#run(async () => {
            const head = await teamClusterObjectStoreProxyService.head(
                await this.#authorize(ownerClusterId, daemonId, daemonPassword),
                bucket,
                objectKey
            );

            return new RawResponse('', objectContentType(head), 200, {
                ...objectHeaders(head),
                ...metadataHeaders(head.metadata)
            });
        });
    }

    @Route(route('GET', OBJECT_PATH))
    read(
        @Param('ownerClusterId') ownerClusterId: string,
        @Param('bucket') bucket: string,
        @Param('*') objectKey: string,
        @Header(TEAM_CLUSTER_OBJECT_STORE_DAEMON_ID_HEADER) daemonId: string | undefined,
        @Header(TEAM_CLUSTER_OBJECT_STORE_DAEMON_PASSWORD_HEADER) daemonPassword: string | undefined,
        @Header(TEAM_CLUSTER_OBJECT_STORE_SKIP_METADATA_HEADER) skipMetadata: string | undefined,
        @Header('range') range: string | undefined
    ){
        return this.#run(async () => {
            const skip = trimmed(skipMetadata);
            const rangeHeader = trimmed(range);
            const object = await teamClusterObjectStoreProxyService.openRead(
                await this.#authorize(ownerClusterId, daemonId, daemonPassword),
                bucket,
                objectKey,
                {
                    ...(skip === '1' || skip === 'true' ? { skipMetadata: true } : {}),
                    ...(rangeHeader ? { rangeHeader } : {})
                }
            );

            return new RawResponse(object.stream, objectContentType(object), isPartialContent(object.headers) ? 206 : 200, {
                ...objectHeaders(object),
                ...metadataHeaders(object.metadata),
                ...rangeHeaders(object.headers)
            });
        });
    }

    @Route(route('PUT', OBJECT_PATH), { body: 'stream' })
    @Status(201)
    write(
        @Param('ownerClusterId') ownerClusterId: string,
        @Param('bucket') bucket: string,
        @Param('*') objectKey: string,
        @Header(TEAM_CLUSTER_OBJECT_STORE_DAEMON_ID_HEADER) daemonId: string | undefined,
        @Header(TEAM_CLUSTER_OBJECT_STORE_DAEMON_PASSWORD_HEADER) daemonPassword: string | undefined,
        @Body() body: Readable,
        @Req() req: FastifyRequest
    ){
        return this.#run(async () => {
            const contentType = trimmed(req.headers['content-type']);
            const contentEncoding = trimmed(req.headers['content-encoding']);

            await teamClusterObjectStoreProxyService.write(await this.#authorize(ownerClusterId, daemonId, daemonPassword), {
                bucket,
                objectKey,
                stream: body,
                contentLength: parseContentLength(req.headers['content-length']),
                ...(contentType ? { contentType } : {}),
                ...(contentEncoding ? { contentEncoding } : {}),
                metadata: readMetadataHeaders(req)
            });
        });
    }

    @Route(route('DELETE', OBJECT_PATH))
    delete(
        @Param('ownerClusterId') ownerClusterId: string,
        @Param('bucket') bucket: string,
        @Param('*') objectKey: string,
        @Header(TEAM_CLUSTER_OBJECT_STORE_DAEMON_ID_HEADER) daemonId: string | undefined,
        @Header(TEAM_CLUSTER_OBJECT_STORE_DAEMON_PASSWORD_HEADER) daemonPassword: string | undefined
    ){
        return this.#run(async () => {
            await teamClusterObjectStoreProxyService.delete(
                await this.#authorize(ownerClusterId, daemonId, daemonPassword),
                bucket,
                objectKey
            );
        });
    }

    @Route(route('POST', OBJECT_PATH))
    postObject() {
        return methodNotAllowed('GET, HEAD, PUT, DELETE');
    }

    @Route(route('PATCH', OBJECT_PATH))
    patchObject() {
        return methodNotAllowed('GET, HEAD, PUT, DELETE');
    }
}
