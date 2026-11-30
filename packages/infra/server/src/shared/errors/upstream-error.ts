import { RuntimeError } from '@pollium/readable/app/errors';
import { baseCodeOf } from '@pollium/readable-contracts/errors';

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

// The code the daemon answered (`Domain::Cause`, its own detail dropped), read from the failure's
// detail; null for anything but a daemon's refusal.
export const upstreamCodeOf = (error: unknown): string | null => {
    if(!(error instanceof UpstreamError)) return null;
    const detail = error.message.split(':').slice(3).join(':');
    return detail ? baseCodeOf(detail) : null;
};
