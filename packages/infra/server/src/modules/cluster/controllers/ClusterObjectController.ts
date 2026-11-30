import BaseController, { Route, Status } from '@pollium/readable/http/Controller';
import { Body, Header, Param } from '@pollium/readable/http/params';
import { RawResponse } from '@pollium/readable/http/responses';
import clusterObjectTransferService from '@modules/cluster/services/object-store/ClusterObjectTransferService';
import {
    asObjectFailure,
    isPartialContent,
    objectContentType,
    objectHeaders,
    parseContentLength,
    rangeHeaders
} from '@modules/cluster/services/object-store/object-headers';
import { ErrorCodes } from '@core/constants/error-codes';
import { clusterObjectRoutes } from '@volt/contracts/modules/cluster/routes';
import type { Readable } from 'node:stream';

// A signed URL is its own credential: the token in the path says which object, for which team and
// which operation, so these routes take no session.
export default class ClusterObjectController extends BaseController {
    @Route(clusterObjectRoutes.write, { body: 'stream' })
    @Status(201)
    async write(
        @Param('teamId') teamId: string,
        @Param('token') token: string,
        @Body() body: Readable,
        @Header('content-length') contentLength?: string,
        @Header('content-type') contentType?: string,
        @Header('content-encoding') contentEncoding?: string
    ): Promise<void>{
        try {
            await clusterObjectTransferService.write(teamId, token, {
                stream: body,
                contentLength: parseContentLength(contentLength),
                contentType: contentType || undefined,
                contentEncoding: contentEncoding || undefined
            });
        } catch (error: unknown) {
            throw asObjectFailure(error, ErrorCodes.CLUSTER_OBJECT_GATEWAY_FAILED);
        }
    }

    @Route(clusterObjectRoutes.readHead)
    async readHead(
        @Param('teamId') teamId: string,
        @Param('token') token: string
    ): Promise<RawResponse>{
        try {
            const head = await clusterObjectTransferService.head(teamId, token);

            return new RawResponse('', objectContentType(head), 200, objectHeaders(head));
        } catch (error: unknown) {
            throw asObjectFailure(error, ErrorCodes.CLUSTER_OBJECT_GATEWAY_FAILED);
        }
    }

    @Route(clusterObjectRoutes.read)
    async read(
        @Param('teamId') teamId: string,
        @Param('token') token: string,
        @Header('range') range?: string
    ): Promise<RawResponse>{
        try {
            const object = await clusterObjectTransferService.openRead(teamId, token, range ? { rangeHeader: range } : undefined);

            return new RawResponse(object.stream, objectContentType(object), isPartialContent(object.headers) ? 206 : 200, {
                ...objectHeaders(object),
                ...rangeHeaders(object.headers),
                'cache-control': 'private, max-age=900',
                'x-content-type-options': 'nosniff'
            });
        } catch (error: unknown) {
            throw asObjectFailure(error, ErrorCodes.CLUSTER_OBJECT_GATEWAY_FAILED);
        }
    }
}
