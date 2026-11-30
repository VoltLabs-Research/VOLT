import { RuntimeError } from '@pollium/readable/app/errors';
import { ErrorCodes } from '@core/constants/error-codes';
import ApplicationError from '@shared/errors/ApplicationError';

const INVALID_TEXT_REPRESENTATION = '22P02';

const isInvalidTextRepresentation = (error: unknown): boolean => {
    if (!(error instanceof Error) || error.name !== 'QueryFailedError') return false;

    return (error as { driverError?: { code?: unknown } }).driverError?.code === INVALID_TEXT_REPRESENTATION;
};

// The services still throw ApplicationError with VOLT's own codes; each is answered as Readable answers
// an error of its tables, `{ error: code }` with its status. Postgres refusing a value its column cannot
// hold is the caller's mistake, which Readable's constraint errors do not cover.
export const mapError = (error: unknown): RuntimeError | undefined => {
    if (error instanceof ApplicationError) return new RuntimeError(error.code, error.statusCode);
    if (isInvalidTextRepresentation(error)) return new RuntimeError(ErrorCodes.VALIDATION_INVALID_INPUT, 400);

    return undefined;
};
