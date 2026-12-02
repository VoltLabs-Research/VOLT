
import type { ClientRequest, IncomingHttpHeaders, IncomingMessage } from 'node:http';
import type { Readable as NodeReadable } from 'node:stream';
import type {
    TeamClusterObjectGatewayHeadResponse,
    TeamClusterObjectGatewayListEntry
} from '@shared/contracts/types/TeamClusterObjectGateway';
import {
    type TeamClusterObjectGatewayJsonListEntry,
    TEAM_CLUSTER_OBJECT_STORE_METADATA_HEADER_PREFIX
} from '@voltstack/daemon-cluster-client';


export interface RawHttpResponse {
    statusCode: number;
    headers: Headers;
    stream: NodeReadable;
}

const headersFromIncoming = (headers: IncomingHttpHeaders): Headers => {
    const normalized = new Headers();

    for (const [headerName, headerValue] of Object.entries(headers)) {
        if (Array.isArray(headerValue)) {
            for (const value of headerValue) {
                normalized.append(headerName, value);
            }
            continue;
        }

        if (typeof headerValue === 'string') {
            normalized.set(headerName, headerValue);
        }
    }

    return normalized;
};

export const toRawHttpResponse = (response: IncomingMessage): RawHttpResponse => ({
    statusCode: response.statusCode || 0,
    headers: headersFromIncoming(response.headers),
    stream: response
});

// A body stream that fails takes the request down with it, so the caller sees the error.
export const sendRequestBody = (request: ClientRequest, body: Buffer | NodeReadable | undefined): void => {
    if (!body || Buffer.isBuffer(body)) {
        request.end(body);
        return;
    }

    body.once('error', (error: Error) => {
        request.destroy(error);
    });
    body.pipe(request);
};

export const headersToObject = (headers: Headers): Record<string, string> => {
    const normalized: Record<string, string> = {};
    headers.forEach((headerValue, headerName) => {
        normalized[headerName] = headerValue;
    });
    return normalized;
};

const normalizeMetadataHeaders = (headers: Headers): Record<string, string> => {
    const metadata: Record<string, string> = {};

    headers.forEach((headerValue, headerName) => {
        if (headerName.startsWith(TEAM_CLUSTER_OBJECT_STORE_METADATA_HEADER_PREFIX)) {
            metadata[headerName.slice(TEAM_CLUSTER_OBJECT_STORE_METADATA_HEADER_PREFIX.length)] = headerValue;
        }
    });

    return metadata;
};

export const parseHeadResponse = (headers: Headers): TeamClusterObjectGatewayHeadResponse => {
    const contentLength = headers.get('content-length');
    const lastModified = headers.get('last-modified');

    return {
        contentLength: contentLength
            ? Number(contentLength)
            : undefined,
        contentType: headers.get('content-type') || undefined,
        contentEncoding: headers.get('content-encoding') || undefined,
        etag: headers.get('etag') || undefined,
        lastModified: lastModified
            ? new Date(lastModified)
            : undefined,
        metadata: normalizeMetadataHeaders(headers)
    };
};

export const parseListEntry = (entry: TeamClusterObjectGatewayJsonListEntry): TeamClusterObjectGatewayListEntry => ({
    key: entry.key,
    contentLength: entry.contentLength,
    etag: entry.etag,
    lastModified: entry.lastModified
        ? new Date(entry.lastModified)
        : undefined
});
