import { copyFor } from '@pollium/readable-react/errors/copy';
import { AuthErrors, OAuthErrors, UserErrors } from '@volt/contracts/modules/auth/errors';

const SIGNED_OUT = 'Your session has ended - Please sign in again';

const accountCopy = copyFor(AuthErrors, {
    Unauthorized: SIGNED_OUT,
    InvalidToken: SIGNED_OUT,
    CredentialsInvalid: 'That email and password do not match',
    CurrentPasswordRequired: 'Enter your current password',
    EmailTaken: 'An account with that email already exists',
    GuestSeedRequired: 'This guest session cannot be resumed',
    PasswordIncorrect: 'That password is not right'
});

const oauthCopy = copyFor(OAuthErrors, {
    StrategyFailed: 'The sign-in provider did not answer; try again'
});

const userCopy = copyFor(UserErrors, {
    NotFound: 'That account no longer exists'
});

/** What the auth and account endpoints' own refusals say. */
export const authCopy = accountCopy.with(oauthCopy, userCopy);
