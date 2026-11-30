import { ErrorCodes } from '@core/constants/error-codes';
import ApplicationError from '@shared/errors/ApplicationError';
import type {
    SignInInput,
    SignUpInput,
    UpdatePasswordInput
} from '@volt/contracts/modules/auth/http';

const PASSWORD_MIN_LENGTH = 8;

// The rules a well-formed body still has to meet, each refused with the code the sign-in forms read.
const requireText = (value: string, error: ApplicationError): string => {
    if (!value.trim()) throw error;

    return value;
};

const requirePassword = (password: string): string => {
    requireText(password, ApplicationError.badRequest(ErrorCodes.AUTH_PASSWORD_REQUIRED, 'Password is required'));

    if ([...password].length < PASSWORD_MIN_LENGTH) {
        throw ApplicationError.badRequest(
            ErrorCodes.AUTH_PASSWORD_TOO_SHORT,
            `Password must be at least ${PASSWORD_MIN_LENGTH} characters`
        );
    }

    return password;
};

export const checkSignIn = (input: SignInInput): SignInInput => {
    const invalid = ApplicationError.unauthorized(ErrorCodes.AUTH_CREDENTIALS_INVALID, 'Invalid email or password');

    return {
        email: requireText(input.email, invalid),
        password: requireText(input.password, invalid)
    };
};

export const checkSignUp = (input: SignUpInput): SignUpInput => {
    const nameRequired = ApplicationError.badRequest(ErrorCodes.AUTH_NAME_REQUIRED, 'First and last name are required');

    return {
        email: requireText(input.email, ApplicationError.badRequest(ErrorCodes.AUTH_EMAIL_REQUIRED, 'Email is required')),
        firstName: requireText(input.firstName, nameRequired),
        lastName: input.lastName,
        password: requirePassword(input.password)
    };
};

export const checkNewPassword = (input: UpdatePasswordInput): UpdatePasswordInput => ({
    password: requirePassword(input.password),
    passwordCurrent: input.passwordCurrent
});
