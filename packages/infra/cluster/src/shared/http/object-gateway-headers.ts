import type { IncomingHttpHeaders } from 'node:http';
import type { LocalClusterObjectStat } from '@shared/contracts/types/cluster-object-store';
import type { ObjectByteRange } from '@shared/http/object-gateway-range';
import { TEAM_CLUSTER_OBJECT_STORE_METADATA_HEADER_PREFIX } from '@voltstack/daemon-cluster-client';

const S3_METADATA_HEADER_PREFIX = 'x-amz-meta-';
const DEFAULT_CONTENT_TYPE = 'application/octet-stream';

const readObjectMetadata = (stat: LocalClusterObjectStat): Record<string, string> => {
    const metadata: Record<string, string> = {};
    for (const [key, value] of Object.entries(stat.metaData)) {
        metadata[key.toLowerCase()] = value;
    }
    return metadata;
};

const entityHeaders = (stat: LocalClusterObjectStat, metadata: Record<string, string>): Record<string, string> => ({
    ...(metadata['content-encoding'] ? { 'content-encoding': metadata['content-encoding'] } : {}),
    ...(stat.etag ? { etag: stat.etag } : {}),
    ...(stat.lastModified ? { 'last-modified': stat.lastModified.toUTCString() } : {})
});

export const objectContentType = (stat: LocalClusterObjectStat | null): string => (
    (stat && readObjectMetadata(stat)['content-type']) || DEFAULT_CONTENT_TYPE
);

export const objectHeaders = (stat: LocalClusterObjectStat): Record<string, string> => {
    const metadata = readObjectMetadata(stat);
    const headers: Record<string, string> = {
        ...entityHeaders(stat, metadata),
        'content-length': String(stat.size)
    };

    for (const [metadataKey, metadataValue] of Object.entries(metadata)) {
        if (metadataKey.startsWith(S3_METADATA_HEADER_PREFIX)) {
            headers[`${TEAM_CLUSTER_OBJECT_STORE_METADATA_HEADER_PREFIX}${metadataKey.slice(S3_METADATA_HEADER_PREFIX.length)}`] = metadataValue;
        }
    }

    return headers;
};

// A range read with the metadata skipped still names the entity, so a resumed download can check it.
export const partialObjectHeaders = (
    stat: LocalClusterObjectStat,
    range: ObjectByteRange,
    includeMetadata: boolean
): Record<string, string> => ({
    ...(includeMetadata ? objectHeaders(stat) : entityHeaders(stat, readObjectMetadata(stat))),
    'accept-ranges': 'bytes',
    'content-length': String(range.length),
    'content-range': `bytes ${range.start}-${range.end}/${stat.size}`
});

const firstOf = (value: string | string[] | undefined): string | undefined => (
    Array.isArray(value) ? value[0] : value
);

export const readUploadMetadata = (headers: IncomingHttpHeaders): Record<string, string> | undefined => {
    const metadata: Record<string, string> = {};
    const contentType = firstOf(headers['content-type']);
    const contentEncoding = firstOf(headers['content-encoding']);

    if (contentType) {
        metadata['Content-Type'] = contentType;
    }

    if (contentEncoding) {
        metadata['Content-Encoding'] = contentEncoding;
    }

    for (const [headerName, headerValue] of Object.entries(headers)) {
        if (!headerName.startsWith(TEAM_CLUSTER_OBJECT_STORE_METADATA_HEADER_PREFIX)) {
            continue;
        }

        const headerSuffix = headerName.slice(TEAM_CLUSTER_OBJECT_STORE_METADATA_HEADER_PREFIX.length);
        const singleValue = firstOf(headerValue);
        if (headerSuffix && singleValue) {
            // The store prefixes custom keys itself; prefixing here stored them twice-prefixed.
            metadata[headerSuffix] = singleValue;
        }
    }

    return Object.keys(metadata).length > 0 ? metadata : undefined;
};
