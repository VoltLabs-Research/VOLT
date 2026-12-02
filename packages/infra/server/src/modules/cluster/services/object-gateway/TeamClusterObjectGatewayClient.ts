import { RuntimeError } from '@pollium/readable/app/errors';

import bytePlaneResolver from '@modules/cluster/services/object-gateway/BytePlaneResolver';
import objectGatewayAccessTokenProvider from '@modules/cluster/services/object-gateway/object-gateway-access-token';
import objectGatewayDirectTransport, {
    ObjectGatewayDialError
} from '@modules/cluster/services/object-gateway/object-gateway-direct-transport';
import objectGatewayHttpSessionPool from '@modules/cluster/services/object-gateway/object-gateway-http-session-pool';
import {
    buildCollectionPath,
    buildComposePath,
    buildObjectPath,
    buildReadHeaders,
    buildUploadHeaders
} from '@modules/cluster/services/object-gateway/object-gateway-paths';
import {
    headersToObject,
    parseHeadResponse,
    parseListEntry
} from '@modules/cluster/services/object-gateway/object-gateway-responses';
import { buffer } from 'node:stream/consumers';
import type {
    ObjectGatewayOperationName,
    ObjectGatewayRequestOptions
} from '@modules/cluster/services/object-gateway/object-gateway-http-session-pool';
import type { TeamClusterObjectGatewayReadOptions } from '@modules/cluster/services/object-gateway/object-gateway-paths';
import type { RawHttpResponse } from '@modules/cluster/services/object-gateway/object-gateway-responses';
import type {
    TeamClusterObjectGatewayListRequest,
    TeamClusterObjectGatewayListEntry,
    TeamClusterObjectGatewayListResponse,
    TeamClusterObjectGatewayHeadResponse,
    TeamClusterObjectGatewayStreamResponse,
    TeamClusterObjectGatewayPutStreamRequest,
    TeamClusterObjectGatewayPutBufferRequest,
    TeamClusterObjectGatewayComposeRequest
} from '@shared/contracts/types/TeamClusterObjectGateway';
import {
    type TeamClusterObjectGatewayJsonListResponse,
    TEAM_CLUSTER_DIRECT_ACCESS_TOKEN_HEADER
} from '@voltstack/daemon-cluster-client';
import type { ApiError, ApiResponse } from '@pollium/readable-contracts/http';
import logger from '@shared/logger';
import type { StorageCleanupTarget } from '@shared/utilities/storage-cleanup-prefixes';
import { UpstreamError, isNotFound } from '@shared/errors/upstream-error';
import { ClusterObjectErrors } from '@volt/contracts/modules/cluster/errors';

const DEFAULT_LIST_LIMIT = 100;

const isStaleSessionError = (error: unknown): boolean => {
    const code = (error as { code?: string }).code;
    return code === 'ECONNRESET' || code === 'EPIPE';
};

const isReplayableBody = (body: ObjectGatewayRequestOptions['body']): boolean => (
    body === undefined || Buffer.isBuffer(body)
);

class TeamClusterObjectGatewayClient {
    async list(
        teamClusterId: string,
        request: TeamClusterObjectGatewayListRequest
    ): Promise<TeamClusterObjectGatewayListResponse> {
        const query = new URLSearchParams();
        query.set('limit', String(request.limit ?? DEFAULT_LIST_LIMIT));

        if (request.prefix) {
            query.set('prefix', request.prefix);
        }

        if (request.cursor) {
            query.set('cursor', request.cursor);
        }

        const response = await this.fetchJson<TeamClusterObjectGatewayJsonListResponse>(teamClusterId, {
            method: 'GET',
            path: `${buildCollectionPath(request.bucket)}?${query.toString()}`
        }, 'list');

        return {
            keys: response.keys,
            objects: response.objects.map(parseListEntry),
            nextCursor: response.nextCursor
        };
    }

    async *listAllEntries(
        teamClusterId: string,
        request: Omit<TeamClusterObjectGatewayListRequest, 'cursor'>
    ): AsyncIterable<TeamClusterObjectGatewayListEntry> {
        let cursor: string | undefined;

        do {
            const page = await this.list(teamClusterId, {
                ...request,
                cursor
            });

            for (const entry of page.objects) {
                yield entry;
            }

            cursor = page.nextCursor;
        } while (cursor);
    }

    async *listAll(teamClusterId: string, request: Omit<TeamClusterObjectGatewayListRequest, 'cursor'>): AsyncIterable<string> {
        for await (const entry of this.listAllEntries(teamClusterId, request)) {
            yield entry.key;
        }
    }

    async head(teamClusterId: string, bucket: string, objectKey: string): Promise<TeamClusterObjectGatewayHeadResponse> {
        const response = await this.fetch(teamClusterId, {
            method: 'HEAD',
            path: buildObjectPath(bucket, objectKey)
        }, 'head');

        const head = parseHeadResponse(response.headers);
        await buffer(response.stream);

        return head;
    }

    async exists(teamClusterId: string, bucket: string, objectKey: string): Promise<boolean> {
        try {
            await this.head(teamClusterId, bucket, objectKey);
            return true;
        } catch (error) {
            if (isNotFound(error)) {
                return false;
            }

            throw error;
        }
    }

    async getStream(
        teamClusterId: string,
        bucket: string,
        objectKey: string,
        options?: TeamClusterObjectGatewayReadOptions
    ): Promise<TeamClusterObjectGatewayStreamResponse> {
        const response = await this.fetch(teamClusterId, {
            method: 'GET',
            path: buildObjectPath(bucket, objectKey),
            headers: buildReadHeaders(options)
        }, 'get');

        return {
            ...parseHeadResponse(response.headers),
            headers: headersToObject(response.headers),
            stream: response.stream
        };
    }

    async getBuffer(teamClusterId: string, bucket: string, objectKey: string): Promise<Buffer> {
        const response = await this.fetch(teamClusterId, {
            method: 'GET',
            path: buildObjectPath(bucket, objectKey),
            headers: buildReadHeaders({ skipMetadata: true })
        }, 'get');

        return buffer(response.stream);
    }

    async putStream(teamClusterId: string, request: TeamClusterObjectGatewayPutStreamRequest): Promise<void> {
        await this.fetch(teamClusterId, {
            method: 'PUT',
            path: buildObjectPath(request.bucket, request.objectKey),
            headers: buildUploadHeaders(request),
            body: request.stream
        }, 'put').then((response) => buffer(response.stream));
    }

    async putBuffer(teamClusterId: string, request: TeamClusterObjectGatewayPutBufferRequest): Promise<void> {
        await this.fetch(teamClusterId, {
            method: 'PUT',
            path: buildObjectPath(request.bucket, request.objectKey),
            headers: buildUploadHeaders(request),
            body: request.buffer
        }, 'put').then((response) => buffer(response.stream));
    }

    async composeObject(teamClusterId: string, request: TeamClusterObjectGatewayComposeRequest): Promise<void> {
        const body = Buffer.from(JSON.stringify({
            objectKey: request.objectKey,
            sourceObjectKeys: request.sourceObjectKeys,
            ...(request.metadata ? { metadata: request.metadata } : {})
        }));

        await this.fetch(teamClusterId, {
            method: 'POST',
            path: buildComposePath(request.bucket),
            headers: {
                'content-type': 'application/json',
                'content-length': String(body.length)
            },
            body
        }, 'compose').then((response) => buffer(response.stream));
    }

    async deleteObject(teamClusterId: string, bucket: string, objectKey: string): Promise<void> {
        await this.fetch(teamClusterId, {
            method: 'DELETE',
            path: buildObjectPath(bucket, objectKey)
        }, 'delete').then((response) => buffer(response.stream));
    }

    async deleteByPrefix(teamClusterId: string, bucket: string, prefix: string): Promise<number | undefined> {
        const query = new URLSearchParams();
        query.set('prefix', prefix);

        const response = await this.fetchJson<{ deletedCount: number }>(teamClusterId, {
            method: 'DELETE',
            path: `${buildCollectionPath(bucket)}?${query.toString()}`
        }, 'delete-prefix');

        return response.deletedCount;
    }

    // Each prefix is tried even when another fails; a failure is logged and leaves that prefix behind.
    async deleteEachPrefix(teamClusterId: string, targets: StorageCleanupTarget[]): Promise<void> {
        const results = await Promise.allSettled(
            targets.map((target) => this.deleteByPrefix(teamClusterId, target.bucket, target.prefix))
        );

        results.forEach((result, index) => {
            if (result.status === 'rejected') {
                const target = targets[index];
                logger.warn(
                    result.reason,
                    `@object-gateway: failed to delete team cluster ${teamClusterId} storage prefix ${target.bucket}/${target.prefix}`
                );
            }
        });
    }

    private async fetchJson<T>(
        teamClusterId: string,
        options: ObjectGatewayRequestOptions,
        operation: ObjectGatewayOperationName
    ): Promise<T> {
        const response = await this.fetch(teamClusterId, options, operation);
        return (JSON.parse((await buffer(response.stream)).toString('utf8')) as ApiResponse<T>).data;
    }

    private async fetch(
        teamClusterId: string,
        options: ObjectGatewayRequestOptions,
        operation: ObjectGatewayOperationName
    ): Promise<RawHttpResponse> {
        try {
            return await this.attempt(teamClusterId, options, operation);
        } catch (error) {
            if (!isStaleSessionError(error) || !isReplayableBody(options.body)) {
                throw error;
            }

            objectGatewayHttpSessionPool.discardCluster(teamClusterId);
            return this.attempt(teamClusterId, options, operation);
        }
    }

    private async attempt(
        teamClusterId: string,
        options: ObjectGatewayRequestOptions,
        operation: ObjectGatewayOperationName
    ): Promise<RawHttpResponse> {
        const accessToken = await objectGatewayAccessTokenProvider.resolve(teamClusterId);
        const headers = new Headers(options.headers);
        headers.set(TEAM_CLUSTER_DIRECT_ACCESS_TOKEN_HEADER, accessToken.token);

        const baseUrl = bytePlaneResolver.resolveBaseUrl(teamClusterId);
        if (baseUrl) {
            try {
                return await this.attemptDirect(baseUrl, options, headers, operation);
            } catch (error) {
                if (!(error instanceof ObjectGatewayDialError)) {
                    throw error;
                }

                if (isStaleSessionError(error.cause)) {
                    throw error.cause;
                }

                if (!isReplayableBody(options.body)) {
                    throw error;
                }

                bytePlaneResolver.markUnreachable(teamClusterId, error.cause.message);
            }
        }

        return this.attemptOverTunnel(teamClusterId, options, headers, operation);
    }

    private async attemptDirect(
        baseUrl: string,
        options: ObjectGatewayRequestOptions,
        headers: Headers,
        operation: ObjectGatewayOperationName
    ): Promise<RawHttpResponse> {
        const response = await objectGatewayDirectTransport.request(baseUrl, options, headers, operation);

        if (response.statusCode >= 200 && response.statusCode < 300) {
            return response;
        }

        throw await this.toGatewayError(response, operation);
    }

    private async attemptOverTunnel(
        teamClusterId: string,
        options: ObjectGatewayRequestOptions,
        headers: Headers,
        operation: ObjectGatewayOperationName
    ): Promise<RawHttpResponse> {
        const session = await objectGatewayHttpSessionPool.acquire(teamClusterId, operation);

        try {
            const response = await objectGatewayHttpSessionPool.request(session, options, headers, operation);

            if (response.statusCode >= 200 && response.statusCode < 300) {
                objectGatewayHttpSessionPool.bindResponseLifecycle(response.stream, session);
                return response;
            }

            const gatewayError = await this.toGatewayError(response, operation);
            objectGatewayHttpSessionPool.release(session);
            throw gatewayError;
        } catch (error) {
            objectGatewayHttpSessionPool.release(session, true);
            throw error;
        }
    }

    private async toGatewayError(
        response: RawHttpResponse,
        operation: ObjectGatewayOperationName
    ): Promise<RuntimeError> {
        const payloadBuffer = await buffer(response.stream);

        // A HEAD refusal has no body, and a proxy in between may answer with anything.
        let code: string | undefined;
        try {
            const { error } = JSON.parse(payloadBuffer.toString('utf8')) as Partial<ApiError>;
            code = typeof error === 'string' ? error : undefined;
        } catch {
            code = undefined;
        }

        logger.warn(`@object-gateway: ${operation} failed status=${response.statusCode} code=${code}`);

        return new UpstreamError(ClusterObjectErrors.GatewayFailed(code), response.statusCode);
    }
}

export default new TeamClusterObjectGatewayClient();
