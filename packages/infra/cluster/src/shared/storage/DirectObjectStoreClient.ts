import { singleton } from '@shared/utilities/singleton';
import { getConfig } from '@core/config/daemon';
import type { DaemonConfig } from '@core/config/daemon';
import type {
    ClusterObjectHeadResponse,
    ClusterObjectListEntry,
    ClusterObjectListRequest,
    ClusterObjectListResponse,
    ClusterObjectReadOptions,
    ClusterObjectStreamResponse,
    RemoteClusterObjectPutBufferRequest,
    RemoteClusterObjectPutStreamRequest
} from '@shared/contracts/types/cluster-object-store';
import { readPositiveIntegerEnv } from '@shared/utilities/env';
import http from 'node:http';
import https from 'node:https';
import { text } from 'node:stream/consumers';
import type { Readable } from 'node:stream';
import {
    TEAM_CLUSTER_OBJECT_STORE_DAEMON_ID_HEADER,
    TEAM_CLUSTER_OBJECT_STORE_DAEMON_PASSWORD_HEADER,
    TEAM_CLUSTER_OBJECT_STORE_METADATA_HEADER_PREFIX,
    TEAM_CLUSTER_OBJECT_STORE_PROXY_BASE_PATH,
    TEAM_CLUSTER_OBJECT_STORE_SKIP_METADATA_HEADER,
    type TeamClusterObjectGatewayJsonListEntry,
    type TeamClusterObjectGatewayJsonListResponse
} from '@voltstack/daemon-cluster-client';
import type { ApiError, ApiResponse } from '@pollium/readable-contracts/http';

interface DirectObjectStoreRequestInit {
    method: string;
    headers?: HeadersInit;
    body?: Buffer | Readable;
}

interface DirectObjectStoreFetchInit extends RequestInit {
    duplex?: 'half';
}

const OBJECT_STORE_PROXY_REQUEST_TIMEOUT_MS = readPositiveIntegerEnv(
    'TEAM_CLUSTER_OBJECT_STORE_PROXY_REQUEST_TIMEOUT_MS'
) ?? 10 * 60 * 1000;
const OBJECT_STORE_PROXY_FAST_REQUEST_TIMEOUT_MS = readPositiveIntegerEnv(
    'TEAM_CLUSTER_OBJECT_STORE_PROXY_FAST_REQUEST_TIMEOUT_MS'
) ?? 45_000;

const toListEntry = (entry: TeamClusterObjectGatewayJsonListEntry): ClusterObjectListEntry => ({
    key: entry.key,
    contentLength: entry.contentLength,
    etag: entry.etag,
    lastModified: entry.lastModified ? new Date(entry.lastModified) : undefined
});

const toListResponse = (payload: TeamClusterObjectGatewayJsonListResponse): ClusterObjectListResponse => ({
    keys: payload.keys,
    objects: payload.objects.map(toListEntry),
    nextCursor: payload.nextCursor
});

const readErrorCode = (payloadText: string): string | undefined => {
    try {
        const { error } = JSON.parse(payloadText) as Partial<ApiError>;
        return typeof error === 'string' ? error : undefined;
    } catch {
        return undefined;
    }
};

const proxyFailure = (statusCode: number, payloadText: string): Error => {
    const code = readErrorCode(payloadText);
    return Object.assign(
        new Error(`Object store proxy request failed with status ${statusCode}${code ? ` (${code})` : ''}`),
        {
            name: 'ObjectStoreProxyError',
            statusCode,
            code
        }
    );
};

const proxyTimeout = (timeoutMs: number): Error => Object.assign(
    new Error(`Object store proxy request timed out after ${timeoutMs}ms`),
    {
        name: 'ObjectStoreProxyTimeoutError',
        statusCode: 504
    }
);

const toHeaders = (incoming: http.IncomingHttpHeaders): Headers => {
    const headers = new Headers();
    for (const [name, value] of Object.entries(incoming)) {
        for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) {
            headers.append(name, item);
        }
    }
    return headers;
};

const parseHeadResponse = (headers: Headers): ClusterObjectHeadResponse => {
    const metadata: Record<string, string> = {};

    headers.forEach((headerValue, headerName) => {
        if (!headerName.startsWith(TEAM_CLUSTER_OBJECT_STORE_METADATA_HEADER_PREFIX)) {
            return;
        }

        metadata[headerName.slice(TEAM_CLUSTER_OBJECT_STORE_METADATA_HEADER_PREFIX.length)] = headerValue;
    });

    const contentLengthHeader = headers.get('content-length');
    const lastModified = headers.get('last-modified');

    return {
        contentLength: contentLengthHeader ? Number(contentLengthHeader) : undefined,
        contentType: headers.get('content-type') ?? undefined,
        contentEncoding: headers.get('content-encoding') ?? undefined,
        etag: headers.get('etag') ?? undefined,
        lastModified: lastModified ? new Date(lastModified) : undefined,
        metadata
    };
};

export class DirectObjectStoreClient {
    constructor(
        private readonly config: DaemonConfig
    ) {}

    async list(
        ownerClusterId: string,
        request: ClusterObjectListRequest
    ): Promise<ClusterObjectListResponse> {
        const query = new URLSearchParams();
        if (request.prefix) {
            query.set('prefix', request.prefix);
        }

        if (request.cursor) {
            query.set('cursor', request.cursor);
        }

        if (request.limit !== undefined) {
            query.set('limit', request.limit.toString());
        }

        const response = await this.fetch(
            this.buildCollectionPath(ownerClusterId, request.bucket, query),
            { method: 'GET' },
            OBJECT_STORE_PROXY_FAST_REQUEST_TIMEOUT_MS
        );
        return toListResponse((await response.json() as ApiResponse<TeamClusterObjectGatewayJsonListResponse>).data);
    }

    readonly head = async (ownerClusterId: string, bucket: string, objectKey: string): Promise<ClusterObjectHeadResponse> => {
        const response = await this.fetch(this.buildObjectPath(ownerClusterId, bucket, objectKey), {
            method: 'HEAD'
        }, OBJECT_STORE_PROXY_FAST_REQUEST_TIMEOUT_MS);

        return parseHeadResponse(response.headers);
    };

    async getStream(
        ownerClusterId: string,
        bucket: string,
        objectKey: string,
        options?: ClusterObjectReadOptions
    ): Promise<ClusterObjectStreamResponse> {
        const headers: Record<string, string> = {};
        if (options?.skipMetadata) {
            headers[TEAM_CLUSTER_OBJECT_STORE_SKIP_METADATA_HEADER] = '1';
        }
        if (options?.range) {
            const { offset, length } = options.range;
            headers['Range'] = `bytes=${offset}-${offset + length - 1}`;
        }

        const response = await this.read(this.buildObjectPath(ownerClusterId, bucket, objectKey), headers);

        return {
            ...parseHeadResponse(toHeaders(response.headers)),
            stream: response
        };
    }

    readonly putBuffer = async (ownerClusterId: string, request: RemoteClusterObjectPutBufferRequest): Promise<void> => {
        await this.fetch(this.buildObjectPath(ownerClusterId, request.bucket, request.objectKey), {
            method: 'PUT',
            headers: this.buildUploadHeaders(request),
            body: request.buffer
        });
    };

    readonly putStream = async (ownerClusterId: string, request: RemoteClusterObjectPutStreamRequest): Promise<void> => {
        await this.fetch(this.buildObjectPath(ownerClusterId, request.bucket, request.objectKey), {
            method: 'PUT',
            headers: this.buildUploadHeaders(request),
            body: request.stream
        });
    };

    // An object is read as it is stored, as a local read is. fetch decodes a content-coded body
    // (models are stored gzipped) yet still reports the stored length and encoding, so a read through
    // it handed other bytes than the object holds; node:http leaves the body alone.
    private read(path: string, headers: Record<string, string>): Promise<http.IncomingMessage> {
        const timeoutMs = OBJECT_STORE_PROXY_REQUEST_TIMEOUT_MS;
        const url = new URL(path, this.config.voltCloudUrl);
        const transport = url.protocol === 'https:' ? https : http;

        return new Promise((resolve, reject) => {
            const request = transport.request(url, {
                method: 'GET',
                headers: {
                    ...headers,
                    [TEAM_CLUSTER_OBJECT_STORE_DAEMON_ID_HEADER]: this.config.teamClusterId,
                    [TEAM_CLUSTER_OBJECT_STORE_DAEMON_PASSWORD_HEADER]: this.config.daemonPassword
                }
            }, (response) => {
                clearTimeout(timeout);
                const statusCode = response.statusCode ?? 502;
                if (statusCode >= 200 && statusCode < 300) {
                    resolve(response);
                    return;
                }
                text(response).then((payloadText) => reject(proxyFailure(statusCode, payloadText)), reject);
            });

            // Only until the answer starts, as for fetch: the body streams for as long as it takes.
            const timeout = setTimeout(() => request.destroy(proxyTimeout(timeoutMs)), timeoutMs);
            timeout.unref();
            request.once('error', (error) => {
                clearTimeout(timeout);
                reject(error);
            });
            request.end();
        });
    }

    private async fetch(
        path: string,
        init: DirectObjectStoreRequestInit,
        timeoutMs = OBJECT_STORE_PROXY_REQUEST_TIMEOUT_MS
    ): Promise<Response> {
        const headers = new Headers(init.headers);
        headers.set(TEAM_CLUSTER_OBJECT_STORE_DAEMON_ID_HEADER, this.config.teamClusterId);
        headers.set(TEAM_CLUSTER_OBJECT_STORE_DAEMON_PASSWORD_HEADER, this.config.daemonPassword);

        const requestInit: DirectObjectStoreFetchInit = {
            method: init.method,
            headers,
            body: init.body as BodyInit | undefined
        };

        if (init.body && !Buffer.isBuffer(init.body)) {
            requestInit.duplex = 'half';
        }

        const controller = new AbortController();
        const timeout = setTimeout(() => {
            controller.abort(proxyTimeout(timeoutMs));
        }, timeoutMs);
        timeout.unref();
        requestInit.signal = controller.signal;

        let response: Response;
        try {
            response = await fetch(new URL(path, this.config.voltCloudUrl), requestInit);
        } catch (error) {
            if (controller.signal.aborted) {
                throw proxyTimeout(timeoutMs);
            }

            throw error;
        } finally {
            clearTimeout(timeout);
        }

        if (response.ok) {
            return response;
        }

        throw proxyFailure(response.status, await response.text());
    }

    private buildCollectionPath(ownerClusterId: string, bucket: string, query?: URLSearchParams): string {
        const basePath = `${TEAM_CLUSTER_OBJECT_STORE_PROXY_BASE_PATH}/owners/${encodeURIComponent(ownerClusterId)}/buckets/${encodeURIComponent(bucket)}/objects`;
        const queryString = query?.toString();
        return queryString
            ? `${basePath}?${queryString}`
            : basePath;
    }

    private buildObjectPath(ownerClusterId: string, bucket: string, objectKey: string): string {
        const encodedObjectKey = objectKey.split('/').map((segment) => encodeURIComponent(segment)).join('/');
        return `${this.buildCollectionPath(ownerClusterId, bucket)}/${encodedObjectKey}`;
    }

    private buildUploadHeaders(
        request: RemoteClusterObjectPutBufferRequest | RemoteClusterObjectPutStreamRequest
    ): Record<string, string> {
        const headers: Record<string, string> = {
            'content-length': ('buffer' in request ? request.buffer.length : request.contentLength).toString()
        };

        if (request.contentType) {
            headers['content-type'] = request.contentType;
        }

        if (request.contentEncoding) {
            headers['content-encoding'] = request.contentEncoding;
        }

        if (request.metadata) {
            for (const [key, value] of Object.entries(request.metadata)) {
                headers[`${TEAM_CLUSTER_OBJECT_STORE_METADATA_HEADER_PREFIX}${key.toLowerCase()}`] = value;
            }
        }

        return headers;
    }
}

export const getRemoteClient = singleton((): DirectObjectStoreClient => new DirectObjectStoreClient(getConfig()));
