import { defineErrors } from '@pollium/readable-contracts/errors';

export const SystemErrors = defineErrors({
    domain: 'System',
    causes: {
        UpdateForbidden: 403,
        UpdateUnavailable: 409
    }
});
