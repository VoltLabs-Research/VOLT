import { copyFor } from '@pollium/readable-react/errors/copy';
import { SystemErrors } from '@volt/contracts/modules/system/errors';

/** What the server's update refusals say. */
export const systemCopy = copyFor(SystemErrors, {
    UpdateForbidden: 'Only the account that deployed this server can update it',
    UpdateUnavailable: 'There is no update to apply: this server is on the latest release or was not deployed with deploy.sh'
});
