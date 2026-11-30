import { RequestError, type RuntimeError } from '@pollium/readable/app/errors';
import { UnknownRouteErrors } from '@shared/http/not-found';

const INVALID_TEXT_REPRESENTATION = '22P02';

const isInvalidTextRepresentation = (error: unknown): boolean => {
    if (!(error instanceof Error) || error.name !== 'QueryFailedError') return false;

    return (error as { driverError?: { code?: unknown } }).driverError?.code === INVALID_TEXT_REPRESENTATION;
};

// The static files' wildcard route sees every GET no other route takes, and refuses a path it will not
// resolve (`/api//teams`, a `..`) with its own error, which reached the client as a 500.
const isForbiddenStaticPath = (error: unknown): boolean => (
    error instanceof Error && (error as { code?: unknown }).code === 'FST_STATIC_FORBIDDEN_PATH'
);

// Postgres refusing a value its column cannot hold is the caller's mistake, which Readable's constraint
// errors do not cover; a path no route or file answers is an unknown route like any other.
export const mapError = (error: unknown): RuntimeError | undefined => {
    if (isInvalidTextRepresentation(error)) return RequestError.ValidationFailed();
    if (isForbiddenStaticPath(error)) return UnknownRouteErrors.NotFound();
    return undefined;
};
