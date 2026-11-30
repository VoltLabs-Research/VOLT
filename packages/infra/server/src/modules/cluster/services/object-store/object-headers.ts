import { RuntimeError } from '@pollium/readable/app/errors';
import type { TeamClusterObjectGatewayHeadResponse } from '@shared/contracts/types/TeamClusterObjectGateway';
import { ClusterObjectErrors } from '@volt/contracts/modules/cluster/errors';

export const parseContentLength = (value: string | undefined): number | undefined =>
    value ? Number(value) : undefined;

// What a stored object answers with, as the daemon's gateway described it. The type travels apart,
// as the content type of the answer.
export const objectHeaders = (head: TeamClusterObjectGatewayHeadResponse): Record<string, string> => ({
    ...(head.contentLength === undefined ? {} : { 'content-length': String(head.contentLength) }),
    ...(head.contentEncoding ? { 'content-encoding': head.contentEncoding } : {}),
    ...(head.etag ? { etag: head.etag } : {}),
    ...(head.lastModified ? { 'last-modified': head.lastModified.toUTCString() } : {})
});

export const objectContentType = (head: TeamClusterObjectGatewayHeadResponse): string =>
    head.contentType || 'application/octet-stream';

export const rangeHeaders = (headers: Record<string, string> | undefined): Record<string, string> => ({
    ...(headers?.['accept-ranges'] ? { 'accept-ranges': headers['accept-ranges'] } : {}),
    ...(headers?.['content-range'] ? { 'content-range': headers['content-range'] } : {})
});

export const isPartialContent = (headers: Record<string, string> | undefined): boolean =>
    Boolean(headers?.['content-range']);

// An object request that fails for a reason of its own keeps its code; anything else (the daemon gone,
// a socket cut) is the gateway failing.
export const asObjectFailure = (error: unknown): unknown =>
    error instanceof RuntimeError ? error : ClusterObjectErrors.GatewayFailed();
