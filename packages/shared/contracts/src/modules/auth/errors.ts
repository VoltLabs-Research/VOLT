import { AuthErrors as ReadableAuthErrors, defineErrors } from '@pollium/readable-contracts/errors';

// Readable's own causes are spread in, so every Auth code is thrown and described from this table.
export const AuthErrors = defineErrors({
    domain: ReadableAuthErrors.domain,
    causes: {
        ...ReadableAuthErrors.causes,
        CredentialsInvalid: 401,
        CurrentPasswordRequired: 400,
        EmailTaken: 409,
        GuestSeedRequired: 400,
        PasswordIncorrect: 400
    }
});

// Never an HTTP answer: the OAuth callback redirects to the web app with the code in its query.
export const OAuthErrors = defineErrors({
    domain: 'OAuth',
    causes: {
        StrategyFailed: 502
    }
});

export const UserErrors = defineErrors({
    domain: 'User',
    causes: {
        NotFound: 404
    }
});
