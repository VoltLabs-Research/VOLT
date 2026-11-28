import { defineErrors } from '@pollium/readable-contracts/errors';

export const SessionErrors = defineErrors({
    domain: 'Session',
    causes: {
        NotFound: 404,
        RevokeForbidden: 403
    }
});
