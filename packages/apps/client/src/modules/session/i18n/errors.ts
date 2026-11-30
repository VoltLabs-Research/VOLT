import { copyFor } from '@pollium/readable-react/errors/copy';
import { SessionErrors } from '@volt/contracts/modules/session/errors';

/** What the session endpoints' own refusals say; the codes every endpoint answers are the app's. */
export const sessionCopy = copyFor(SessionErrors, {
    NotFound: 'That session has already ended',
    RevokeForbidden: 'That session belongs to another account'
});
