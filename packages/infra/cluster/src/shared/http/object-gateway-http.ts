import BaseController, { Route, Status } from '@pollium/readable/http/Controller';
import { Body, Header, Param, Query, Req } from '@pollium/readable/http/params';
import { Middleware, type MiddlewareFn } from '@pollium/readable/http/middleware';
import { RawResponse } from '@pollium/readable/http/responses';
import { ValidationError } from '@pollium/readable/app/errors';
import type { FastifyRequest } from 'fastify';
import type { Readable } from 'node:stream';
import type { FilesystemObjectStore } from '@shared/storage/FilesystemObjectStore';
import type { LocalClusterObjectComposeInput, LocalClusterObjectStat } from '@shared/contracts/types/cluster-object-store';
import { isObjectNotFoundError } from '@shared/contracts/types/cluster-object-store';
import type { MissingObjectResolver, ObjectGatewaySecurity } from '@shared/contracts/types/object-gateway';
import { parseRangeHeader, type ObjectByteRange } from '@shared/http/object-gateway-range';
import {
    objectContentType,
    objectHeaders,
    partialObjectHeaders,
    readUploadMetadata
} from '@shared/http/object-gateway-headers';
import { ObjectGatewayErrors } from '@volt/contracts/modules/cluster/daemon-errors';
import {
    TEAM_CLUSTER_DIRECT_ACCESS_TOKEN_HEADER,
    TEAM_CLUSTER_OBJECT_GATEWAY_BASE_PATH,
    TEAM_CLUSTER_OBJECT_GATEWAY_EXPOSURE_ID,
    TEAM_CLUSTER_OBJECT_GATEWAY_EXPOSURE_NAME,
    TEAM_CLUSTER_OBJECT_STORE_SKIP_METADATA_HEADER,
    TEAM_CLUSTER_SERVICE_EXPOSURE
} from '@voltstack/daemon-cluster-client';

type ComposeBody = Partial<Omit<LocalClusterObjectComposeInput, 'bucket'>>;

export interface ObjectGatewayDependencies {
    objectStore: FilesystemObjectStore;
    teamClusterId: string;
    security: ObjectGatewaySecurity;
    // Asked before a read or a delete answers ObjectNotFound: a model stored in a previous format is
    // converted on its first read, and its old object is what a delete removes.
    missingObjects?: MissingObjectResolver | null;
}

export interface ObjectGatewayHttp {
    Controller: new () => BaseController;
    // Every request is signed in first, an unknown route too, so a stranger learns nothing of the API.
    authorize: MiddlewareFn;
}

const COLLECTION_PATH = `${TEAM_CLUSTER_OBJECT_GATEWAY_BASE_PATH}/buckets/:bucket/objects`;
const COMPOSE_PATH = `${COLLECTION_PATH}/compose`;
const OBJECT_PATH = `${COLLECTION_PATH}/*`;
const COLLECTION_METHODS = 'GET, DELETE';
const OBJECT_METHODS = 'GET, HEAD, PUT, DELETE';
const DEFAULT_LIST_LIMIT = 100;
const MAX_LIST_LIMIT = 1_000;

const route = <const Method extends 'GET' | 'HEAD' | 'PUT' | 'DELETE' | 'POST' | 'PATCH'>(method: Method, path: string) => ({
    method,
    path
});

const methodNotAllowed = (allow: string): RawResponse => new RawResponse(
    JSON.stringify({ error: ObjectGatewayErrors.MethodNotAllowed().message }),
    'application/json; charset=utf-8',
    405,
    { allow }
);

const readComposeBody = (body: ComposeBody | undefined): Omit<LocalClusterObjectComposeInput, 'bucket'> => {
    const errors: Record<string, string> = {};
    if (typeof body?.objectKey !== 'string' || !body.objectKey) {
        errors.objectKey = 'Required';
    }
    if (!Array.isArray(body?.sourceObjectKeys) || !body.sourceObjectKeys.every((key) => typeof key === 'string')) {
        errors.sourceObjectKeys = 'A list of object keys';
    }
    if (Object.keys(errors).length > 0) {
        throw new ValidationError(errors);
    }

    return body as Omit<LocalClusterObjectComposeInput, 'bucket'>;
};

// The daemon's object API on Readable: a factory, because the controller is built with `new` and
// must still reach the store and the token check it is given.
export const createObjectGatewayHttp = ({ objectStore, teamClusterId, security, missingObjects = null }: ObjectGatewayDependencies): ObjectGatewayHttp => {
    const allowedBuckets = new Set(objectStore.listBuckets());

    const authorize: MiddlewareFn = async (req) => {
        const token = req.headers[TEAM_CLUSTER_DIRECT_ACCESS_TOKEN_HEADER];
        if (typeof token !== 'string' || !token) {
            throw ObjectGatewayErrors.DirectAccessTokenRequired();
        }

        const claims = security.verifyDirectAccessToken ? await security.verifyDirectAccessToken(token) : null;
        if (
            !claims
            || claims.ownerClusterId !== teamClusterId
            || claims.exposureId !== TEAM_CLUSTER_OBJECT_GATEWAY_EXPOSURE_ID
            || claims.exposureName !== TEAM_CLUSTER_OBJECT_GATEWAY_EXPOSURE_NAME
            || claims.accessMode !== TEAM_CLUSTER_SERVICE_EXPOSURE.AccessMode.Http
        ) {
            throw ObjectGatewayErrors.InvalidDirectAccessToken();
        }
    };

    const allowedBucket = (bucket: string): string => {
        if (!allowedBuckets.has(bucket)) {
            throw ObjectGatewayErrors.BucketNotAllowed(bucket);
        }
        return bucket;
    };

    const objectKeyOf = (objectKey: string): string => {
        if (!objectKey) {
            throw ObjectGatewayErrors.RouteNotFound();
        }
        return objectKey;
    };

    const asObjectNotFound = async <T>(read: () => Promise<T>): Promise<T> => {
        try {
            return await read();
        } catch (error) {
            if (isObjectNotFoundError(error)) {
                throw ObjectGatewayErrors.ObjectNotFound();
            }
            throw error;
        }
    };

    const withObjectNotFound = async <T>(bucket: string, objectKey: string, read: () => Promise<T>): Promise<T> => {
        try {
            return await read();
        } catch (error) {
            if (isObjectNotFoundError(error) && await missingObjects?.convertMissing(bucket, objectKey)) {
                return asObjectNotFound(read);
            }
            if (isObjectNotFoundError(error)) {
                throw ObjectGatewayErrors.ObjectNotFound();
            }
            throw error;
        }
    };

    const statOf = (bucket: string, objectKey: string): Promise<LocalClusterObjectStat> => (
        withObjectNotFound(bucket, objectKey, () => objectStore.statObject(bucket, objectKey))
    );

    const streamOf = (bucket: string, objectKey: string, range: ObjectByteRange | null): Promise<Readable> => (
        withObjectNotFound(bucket, objectKey, () => (range
            ? objectStore.getObjectRangeStream(bucket, objectKey, range.start, range.length)
            : objectStore.getObjectStream(bucket, objectKey)))
    );

    @Middleware(authorize)
    class ObjectGatewayController extends BaseController {
        @Route(route('GET', COLLECTION_PATH))
        async list(
            @Param('bucket') bucket: string,
            @Query('prefix') prefix: string | undefined,
            @Query('cursor') cursor: string | undefined,
            @Query('limit') limitParam: string | undefined
        ) {
            const allowed = allowedBucket(bucket);
            const limit = limitParam === undefined ? DEFAULT_LIST_LIMIT : Number(limitParam);
            if (!Number.isInteger(limit) || limit <= 0) {
                throw ObjectGatewayErrors.InvalidListLimit();
            }

            return objectStore.listObjectsPage({
                bucket: allowed,
                prefix: prefix ?? '',
                cursor: cursor || undefined,
                limit: Math.min(limit, MAX_LIST_LIMIT)
            });
        }

        @Route(route('DELETE', COLLECTION_PATH))
        async deletePrefix(@Param('bucket') bucket: string, @Query('prefix') prefix: string | undefined) {
            const allowed = allowedBucket(bucket);
            if (!prefix) {
                throw ObjectGatewayErrors.MissingPrefix();
            }

            return {
                deleted: true,
                deletedCount: await objectStore.deleteByPrefix(allowed, prefix)
            };
        }

        @Route(route('POST', COMPOSE_PATH))
        @Status(201)
        async compose(@Param('bucket') bucket: string, @Body() body: ComposeBody | undefined) {
            const allowed = allowedBucket(bucket);
            const { objectKey, sourceObjectKeys, metadata } = readComposeBody(body);
            await objectStore.composeObject({
 bucket: allowed, objectKey, sourceObjectKeys, metadata 
});

            return { composed: true };
        }

        @Route(route('POST', COLLECTION_PATH))
        postCollection() {
            return methodNotAllowed(COLLECTION_METHODS);
        }

        @Route(route('PUT', COLLECTION_PATH))
        putCollection() {
            return methodNotAllowed(COLLECTION_METHODS);
        }

        @Route(route('PATCH', COLLECTION_PATH))
        patchCollection() {
            return methodNotAllowed(COLLECTION_METHODS);
        }

        // Declared before GET, so Fastify does not answer HEAD with the GET handler.
        @Route(route('HEAD', OBJECT_PATH))
        async head(@Param('bucket') bucket: string, @Param('*') objectKey: string) {
            const stat = await statOf(allowedBucket(bucket), objectKeyOf(objectKey));
            return new RawResponse('', objectContentType(stat), 200, objectHeaders(stat));
        }

        @Route(route('GET', OBJECT_PATH))
        async read(
            @Param('bucket') bucket: string,
            @Param('*') objectKey: string,
            @Header(TEAM_CLUSTER_OBJECT_STORE_SKIP_METADATA_HEADER) skipMetadataHeader: string | undefined,
            @Header('range') rangeHeader: string | undefined
        ) {
            const allowed = allowedBucket(bucket);
            const key = objectKeyOf(objectKey);
            const skipMetadata = skipMetadataHeader === '1' || skipMetadataHeader === 'true';
            const stat = skipMetadata && !rangeHeader ? null : await statOf(allowed, key);
            const range = stat ? parseRangeHeader(rangeHeader, stat.size) : null;
            const stream = await streamOf(allowed, key, range);

            if (!stat) {
                return new RawResponse(stream, objectContentType(null));
            }

            return range
                ? new RawResponse(stream, objectContentType(stat), 206, partialObjectHeaders(stat, range, !skipMetadata))
                : new RawResponse(stream, objectContentType(stat), 200, objectHeaders(stat));
        }

        @Route(route('PUT', OBJECT_PATH), { body: 'stream' })
        @Status(201)
        async write(
            @Param('bucket') bucket: string,
            @Param('*') objectKey: string,
            @Body() body: Readable,
            @Req() req: FastifyRequest
        ) {
            const allowed = allowedBucket(bucket);
            const key = objectKeyOf(objectKey);
            const contentLength = Number(req.headers['content-length']);
            if (req.headers['content-length'] === undefined || !Number.isInteger(contentLength) || contentLength < 0) {
                throw ObjectGatewayErrors.MissingContentLength();
            }

            await objectStore.putObjectStream({
                bucket: allowed,
                objectKey: key,
                stream: body,
                size: contentLength,
                metadata: readUploadMetadata(req.headers)
            });
        }

        @Route(route('DELETE', OBJECT_PATH))
        async delete(@Param('bucket') bucket: string, @Param('*') objectKey: string) {
            const allowed = allowedBucket(bucket);
            const key = objectKeyOf(objectKey);
            if (await missingObjects?.removeMissing(allowed, key)) return;
            await statOf(allowed, key);
            await objectStore.removeObject(allowed, key);
        }

        @Route(route('POST', OBJECT_PATH))
        postObject() {
            return methodNotAllowed(OBJECT_METHODS);
        }

        @Route(route('PATCH', OBJECT_PATH))
        patchObject() {
            return methodNotAllowed(OBJECT_METHODS);
        }
    }

    return {
 Controller: ObjectGatewayController, authorize 
};
};
