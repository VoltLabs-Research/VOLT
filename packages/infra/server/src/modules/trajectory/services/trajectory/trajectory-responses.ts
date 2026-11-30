import { RuntimeError } from '@pollium/readable/app/errors';
import { RawResponse } from '@pollium/readable/http/responses';
import { encodeAtomsBinary } from '@modules/trajectory/services/trajectory/atoms-binary-format';
import type { FastifyReply } from 'fastify';
import type { Readable } from 'node:stream';
import type {
    GetAtomsColumnarOutput,
    TrajectoryPreviewResult
} from '@modules/trajectory/services/TrajectoryServiceTypes';

const OCTET_STREAM = 'application/octet-stream';

const PREVIEW_CACHE = 'public, max-age=86400';

interface ModelStream {
    stream: Readable;
    contentEncoding?: string;
    negotiatedContentEncoding?: string | null;
    contentLength?: number;
    objectName?: string;
    etag?: string;
    lastModified?: Date;
}

// A derived model is addressed by everything it was made from, so its bytes never change.
export const immutableStreamResponse = (stream: Readable): RawResponse =>
    new RawResponse(stream, OCTET_STREAM, 200, { 'cache-control': 'public, max-age=31536000' });

// A GLB is sent as stored. A zstd copy goes out with Content-Encoding only to a client that asked
// for it; otherwise X-Volt-Resource-Encoding tells the viewer to decode it itself.
export const modelStreamResponse = (value: ModelStream): RawResponse => {
    const headers: Record<string, string> = {
        'cache-control': 'public, max-age=31536000, immutable'
    };

    if (value.objectName) headers['content-disposition'] = `attachment; filename="${value.objectName}"`;
    if (value.contentEncoding && value.contentEncoding !== 'identity') headers['x-volt-resource-encoding'] = value.contentEncoding;
    if (value.negotiatedContentEncoding) {
        headers['content-encoding'] = value.negotiatedContentEncoding;
        headers.vary = 'Accept-Encoding';
    }
    if ((value.contentLength ?? 0) > 0) headers['content-length'] = String(value.contentLength);
    if (value.etag) headers.etag = value.etag;
    if (value.lastModified) headers['last-modified'] = value.lastModified.toUTCString();

    return new RawResponse(value.stream, 'model/gltf-binary', 200, headers);
};

// A preview is answered 304 when the client holds it already; otherwise as JSON, cached for a day.
export const previewResponse = (
    value: TrajectoryPreviewResult,
    ifNoneMatch: string | undefined,
    reply: FastifyReply
): string | RawResponse => {
    if (ifNoneMatch === value.etag) {
        return new RawResponse('', 'application/json', 304, {
            etag: value.etag,
            'cache-control': PREVIEW_CACHE
        });
    }

    reply.header('cache-control', PREVIEW_CACHE);
    reply.header('etag', value.etag);
    return value.base64;
};

export interface AtomsQuery {
    fmt?: string;
    page?: string;
    limit?: string;
    analysisId?: string;
}

export interface AtomsRequest {
    timestep: number;
    page?: number;
    limit?: number;
    analysisId?: string;
}

// Atoms are only ever sent in VOLT's columnar binary format; the page and limit are of atoms in the
// frame, and the header tells the viewer where it is.
export const readAtomsRequest = (timestep: string, query: AtomsQuery): AtomsRequest => {
    if (query.fmt !== undefined && query.fmt !== 'bin') throw new RuntimeError('TRAJECTORY::ATOMS_UNSUPPORTED_FORMAT', 400);

    const frame = Number(timestep);
    if (!Number.isFinite(frame) || frame < 0) throw new RuntimeError('TRAJECTORY::INVALID_TIMESTEP', 400);

    return {
        timestep: frame,
        page: query.page ? Number(query.page) : undefined,
        limit: query.limit ? Number(query.limit) : undefined,
        analysisId: typeof query.analysisId === 'string' ? query.analysisId : undefined
    };
};

export const atomsBinaryResponse = (value: GetAtomsColumnarOutput): RawResponse => {
    const body = encodeAtomsBinary(value);

    return new RawResponse(body, OCTET_STREAM, 200, {
        'content-length': String(body.byteLength),
        'x-atom-total': String(value.total),
        'x-atom-page': String(value.page),
        'x-atom-limit': String(value.limit),
        'x-atom-total-pages': String(value.totalPages),
        'x-atom-properties': value.propertyNames.join(',')
    });
};
