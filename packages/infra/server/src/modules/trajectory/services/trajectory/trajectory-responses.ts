import { RawResponse } from '@pollium/readable/http/responses';
import { encodeAtomsBinary } from '@modules/trajectory/services/trajectory/atoms-binary-format';
import type { FastifyReply } from 'fastify';
import type { Readable } from 'node:stream';
import type {
    GetAtomsColumnarOutput,
    TrajectoryPreviewResult
} from '@modules/trajectory/services/TrajectoryServiceTypes';
import { TrajectoryErrors } from '@volt/contracts/modules/trajectory/errors';
import type { AtomsQuery } from '@volt/contracts/modules/trajectory/http';

const OCTET_STREAM = 'application/octet-stream';

const PREVIEW_CACHE = 'public, max-age=86400';

// A model's octree sidecar is named after the model it describes, so its bytes never change.
export const immutableStreamResponse = (stream: Readable): RawResponse =>
    new RawResponse(stream, OCTET_STREAM, 200, { 'cache-control': 'public, max-age=31536000' });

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

export interface AtomsRequest {
    timestep: number;
    page?: number;
    limit?: number;
    analysisId?: string;
}

// Atoms are only ever sent in VOLT's columnar binary format; the page and limit are of atoms in the
// frame, and the header tells the viewer where it is.
export const readAtomsRequest = (timestep: string, query: AtomsQuery): AtomsRequest => {
    if (query.fmt !== undefined && query.fmt !== 'bin') throw TrajectoryErrors.AtomsFormatUnsupported();

    const frame = Number(timestep);
    if (!Number.isFinite(frame) || frame < 0) throw TrajectoryErrors.InvalidTimestep();

    return {
        timestep: frame,
        page: query.page,
        limit: query.limit,
        analysisId: query.analysisId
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
