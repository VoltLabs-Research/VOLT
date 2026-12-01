import { aiCopy } from '@/modules/ai/i18n/errors';
import { isApiError, isErrorCodeText, resolveErrorTitle } from '@/shared/errors/core/report-error';
import type { Copy } from '@pollium/readable-react/errors/copy';

const FAILED = 'Volt AI hit a problem. Try again.';

// The codes a turn can fail with that are not the AI table's own.
const ACCESS_COPY: Readonly<Record<string, string>> = {
    'RBAC::InsufficientPermissions': 'Your role in this team cannot use Volt AI.',
    'Team::AccessDenied': 'You no longer have access to this team.',
    'Server::Internal': FAILED
};

const textOf = (copy: Copy): string => typeof copy === 'function' ? copy() : copy;

// `AI::TurnInProgress:detail` names the code before its detail.
const codeOf = (text: string): string => /^[A-Za-z]+::[A-Za-z]+/.exec(text)?.[0] ?? text;

// The socket answers with error codes and a failed turn streams one line; the user reads neither
// code nor stack, so each code a turn can fail with gets a sentence they can act on.
export const chatErrorCopy = (error: Error | string | null | undefined): string | null => {
    if (error === null || error === undefined) return null;

    const text = (typeof error === 'string' ? error : error.message).trim();
    const code = isApiError(error) ? error.code : codeOf(text);
    const named = aiCopy.codes[code];
    if (named !== undefined) return textOf(named);
    if (ACCESS_COPY[code] !== undefined) return ACCESS_COPY[code];

    if (isApiError(error)) return resolveErrorTitle(error, FAILED);
    return text === '' || isErrorCodeText(text) ? FAILED : text;
};
