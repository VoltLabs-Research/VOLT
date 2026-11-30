import { RuntimeError } from '@pollium/readable/app/errors';

// A cluster daemon or its object gateway refused a request. The caller is answered with `failure`, a 502
// whose detail is the daemon's own code; `upstreamStatus` keeps the daemon's status, so the server can
// still tell an object that is not there from a daemon that failed.
export class UpstreamError extends RuntimeError {
    constructor(failure: RuntimeError, readonly upstreamStatus: number) {
        super(failure.message, failure.statusCode);
    }
}

// The server's own not-found, or a daemon's.
export const isNotFound = (error: unknown): boolean => error instanceof UpstreamError
    ? error.upstreamStatus === 404
    : error instanceof RuntimeError && error.statusCode === 404;
