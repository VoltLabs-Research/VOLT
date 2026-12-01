import { ApiError } from '@pollium/readable-react/http/ApiError';
import { ErrorSurface } from '@/shared/contracts/errors';
import { appCopy, statusCopy } from '@/shared/errors/copy';
import { sileo } from 'sileo';
import type { Copy, ErrorCopy } from '@pollium/readable-react/errors/copy';
import type { ErrorCode } from '@pollium/readable-contracts/errors';
import type { RbacErrors, TeamErrors } from '@volt/contracts/modules/team/errors';
import { isTeamRole, type TeamRole } from '@volt/contracts/modules/team/access';
import type { ReportErrorOptions, UserFacingError } from '@/shared/contracts/errors';

const DEFAULT_ERROR_TITLE = 'Something went wrong. Please try again.';

const HANDLED_NOOP: UserFacingError = Object.freeze({
    title: '',
    surface: ErrorSurface.Silent
});

// Errors already shown to the user, so a second report of the same refusal stays silent.
const handled = new WeakSet<ApiError>();

export const isApiError = (error: unknown): error is ApiError => {
    return error instanceof ApiError;
};

// A message that is an error code (`Socket::Unavailable`, `AI::TurnInProgress:detail`), which the
// app's own errors carry as their message too: a code is for the app, never for the user to read.
export const isErrorCodeText = (text: string): boolean => /^[A-Z][A-Za-z]*::[A-Za-z]+/.test(text.trim());

export const isAbortError = (error: unknown): boolean => {
    return error instanceof Error && error.name === 'AbortError';
};

// The refusals that mean the user may not see this at all, which draw an access-denied state.
// Other 403s (a session that is not yours, an invitation sent to another account) are a domain's own
// refusal of one action, and are described by its copy.
const PERMISSION_DENIED_CODES: ReadonlySet<string> = new Set<ErrorCode<typeof RbacErrors> | ErrorCode<typeof TeamErrors>>([
    'RBAC::InsufficientPermissions',
    'Team::AccessDenied',
    'Team::MembershipForbidden'
]);

const namedCode = (error: ApiError): boolean => {
    const body = error.body as { error?: unknown } | undefined;
    return typeof body?.error === 'string';
};

export const isAccessDeniedError = (error: unknown): error is ApiError => {
    return isApiError(error) && error.status === 403 && (PERMISSION_DENIED_CODES.has(error.code) || !namedCode(error));
};

/** What the api named after the code, `t-1` in `Trajectory::NotFound:t-1`. */
export const errorDetail = (error: ApiError): string | undefined => {
    return error.message.startsWith(`${error.code}:`) ? error.message.slice(error.code.length + 1) : undefined;
};

const INSUFFICIENT_ROLE: ErrorCode<typeof RbacErrors> = 'RBAC::InsufficientPermissions';

/** The lowest team role a refusal needs: the api names it after the code, `RBAC::InsufficientPermissions:admin`. */
export const requiredRoleOf = (error: unknown): TeamRole | undefined => {
    if (!isApiError(error) || error.code !== INSUFFICIENT_ROLE) return undefined;
    const role = errorDetail(error);
    return isTeamRole(role) ? role : undefined;
};

export const markApiErrorHandled = (error: unknown): void => {
    if (isApiError(error)) {
        handled.add(error);
    }
};

const textOf = (copy: Copy): string => typeof copy === 'function' ? copy() : copy;

// The copy a domain table or the app gives the error's code, then the network's and the status's
// for a refusal that named no code. Null when nothing describes it, so the caller's fallback shows.
const copyOf = (error: ApiError, copy?: ErrorCopy): string | null => {
    const named = copy?.codes[error.code] ?? appCopy.codes[error.code];
    if (named !== undefined) return textOf(named);
    if (error.isNetworkError) return textOf(appCopy.offline);
    if (namedCode(error)) return null;
    return statusCopy[error.status] ?? null;
};

export const resolveErrorTitle = (error: unknown, fallbackTitle?: string, copy?: ErrorCopy): string => {
    if (isApiError(error)) {
        return copyOf(error, copy) ?? fallbackTitle ?? DEFAULT_ERROR_TITLE;
    }

    if (error instanceof Error && error.message.trim().length > 0 && !isErrorCodeText(error.message)) {
        return error.message;
    }

    if (typeof error === 'string' && error.trim().length > 0 && !isErrorCodeText(error)) {
        return error;
    }

    return fallbackTitle ?? DEFAULT_ERROR_TITLE;
};

export const reportError = (
    error: unknown,
    options?: ReportErrorOptions
): UserFacingError => {
    if (isApiError(error) && handled.has(error)) {
        return HANDLED_NOOP;
    }

    const title = resolveErrorTitle(error, options?.fallbackTitle, options?.copy);
    // The fallback description goes with the fallback title. An error some copy describes says what
    // happened by itself: a rate-limited sign-in is not followed by "check your credentials".
    const isFallback = title === (options?.fallbackTitle ?? DEFAULT_ERROR_TITLE);
    const userError: UserFacingError = {
        title,
        description: isFallback ? options?.fallbackDescription : undefined,
        surface: options?.surface ?? ErrorSurface.Toast
    };

    if (userError.surface === ErrorSurface.Toast) {
        sileo.error({
            title: userError.title,
            description: userError.description
        });

        markApiErrorHandled(error);
    }

    return userError;
};
