import path from 'node:path';
import { download } from '@pollium/readable/http/download';
import type { RawResponse } from '@pollium/readable/http/responses';
import type { TeamClusterObjectGatewayStreamResponse } from '@shared/contracts/types/TeamClusterObjectGateway';
import { TEAM_CLUSTER_OBJECT_STORE_BUCKET } from '@voltstack/daemon-cluster-client';
import { SceneArtifactErrors } from '@volt/contracts/modules/trajectory/errors';

// Every model a cluster stores (frames, colour codings, particle filters, plugin exposures) is a
// quantized, meshopt-compressed glTF binary gzipped once when written, under a key ending in
// MODEL_OBJECT_SUFFIX. It is sent exactly as stored with Content-Encoding: gzip, which every
// browser and HTTP client decodes natively, so the server never re-encodes a model and no client
// carries a decompressor. A model's URL only ever names one content, so it caches for good.
export const MODEL_OBJECT_SUFFIX = '.glb.gz';

const MODEL_CACHE = 'public, max-age=31536000, immutable';

interface ModelObjectSource {
    getStream(teamClusterId: string, bucket: string, objectKey: string): Promise<TeamClusterObjectGatewayStreamResponse>;
}

export const stripModelEncoding = (objectName: string): string => (
    objectName.endsWith(MODEL_OBJECT_SUFFIX) ? objectName.slice(0, -'.gz'.length) : objectName
);

export const getModelStream = async (
    source: ModelObjectSource,
    teamClusterId: string,
    objectName: string
): Promise<RawResponse> => {
    if (!objectName.endsWith(MODEL_OBJECT_SUFFIX)) {
        throw SceneArtifactErrors.NotGlb();
    }

    const response = await source.getStream(teamClusterId, TEAM_CLUSTER_OBJECT_STORE_BUCKET.Models, objectName);
    return download(response.stream, {
        contentType: 'model/gltf-binary',
        filename: path.posix.basename(stripModelEncoding(objectName)),
        disposition: 'inline',
        cache: MODEL_CACHE,
        ...((response.contentLength ?? 0) > 0 ? { length: response.contentLength } : {}),
        headers: {
            'content-encoding': 'gzip',
            ...(response.etag ? { etag: response.etag } : {}),
            ...(response.lastModified ? { 'last-modified': response.lastModified.toUTCString() } : {})
        }
    });
};
