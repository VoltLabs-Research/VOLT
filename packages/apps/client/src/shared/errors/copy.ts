import { copyFor, type AppCopy } from '@pollium/readable-react/errors/copy';
import { RequestProtocolErrors } from '@pollium/readable-contracts/errors';

const SIGNED_OUT = 'Your session has ended - Please sign in again';
const TOO_MANY_REQUESTS = 'Too many requests - Please try again later';

/**
 * What VOLT says for the codes any endpoint may answer. A domain's own codes are described by its
 * error table's copy (`copyFor`), handed to reportError beside the call that may refuse.
 */
export const appCopy: AppCopy = {
    offline: 'Network connection error - Check your internet connection',
    unknown: 'Something went wrong. Please try again.',
    codes: {
        'Auth::Unauthorized': SIGNED_OUT,
        'Auth::InvalidToken': SIGNED_OUT,
        'RateLimit::TooManyRequests': TOO_MANY_REQUESTS,
        // Any team-scoped endpoint refuses a role that lacks the permission it needs.
        'RBAC::InsufficientPermissions': 'Your role in this team does not allow this',
        'Request::InvalidId': 'That link does not point to anything',
        'Request::InvalidPagination': 'That page of the list does not exist',
        'Request::FileMissing': 'Choose a file to upload',
        'Request::FileTooLarge': 'That file is too large to upload',
        'Request::ValidationFailed': 'Some fields are not valid',
        // What Readable answers before any route runs: an unknown route, or a body it cannot read.
        ...copyFor(RequestProtocolErrors, {
            NotFound: 'That address does not exist on the server',
            Malformed: 'The request could not be read',
            BodyTooLarge: 'That is too much to send at once',
            UnsupportedMediaType: 'That kind of file is not accepted'
        }).codes,
        'Database::UniqueViolation': 'Something with that name already exists',
        'Server::Internal': 'An unexpected error occurred',
        'Network::Timeout': 'Request timeout - Check your connection'
    }
};

/** What a refusal says by its status when its body named no code. */
export const statusCopy: Readonly<Record<number, string>> = {
    400: 'Bad Request',
    401: 'Unauthorized - Please sign in again',
    403: 'Forbidden',
    404: 'Resource not found',
    409: 'Conflict',
    429: TOO_MANY_REQUESTS,
    500: 'Server error',
    502: 'Service temporarily unavailable',
    503: 'Service temporarily unavailable',
    504: 'Service temporarily unavailable'
};
