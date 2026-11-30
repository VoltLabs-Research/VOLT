import { RequestError, type RuntimeError } from '@pollium/readable/app/errors';

const INVALID_TEXT_REPRESENTATION = '22P02';

const isInvalidTextRepresentation = (error: unknown): boolean => {
    if (!(error instanceof Error) || error.name !== 'QueryFailedError') return false;

    return (error as { driverError?: { code?: unknown } }).driverError?.code === INVALID_TEXT_REPRESENTATION;
};

// Postgres refusing a value its column cannot hold is the caller's mistake, which Readable's constraint
// errors do not cover.
export const mapError = (error: unknown): RuntimeError | undefined =>
    isInvalidTextRepresentation(error) ? RequestError.ValidationFailed() : undefined;
