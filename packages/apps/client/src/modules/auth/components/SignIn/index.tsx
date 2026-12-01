import { authCopy } from '@/modules/auth/i18n/errors';
import {
    clearPostAuthDestination,
    resolvePostAuthDestination,
    setPostAuthDestination
} from '@/modules/auth/services/post-auth-destination-storage';
import EmailStep from '../EmailStep';
import PasswordStep from '../PasswordStep';
import RegisterStep from '../RegisterStep';
import { ErrorSurface } from '@/shared/contracts/errors';
import { isApiError, reportError } from '@/shared/errors/core/report-error';
import { fieldChecks } from '@/shared/forms/field-checks';
import { Button } from '@heroui/react';
import { useStepper } from '@/shared/ui/hooks/use-stepper';
import { buildBackendUrl, isEndpointPinnedByEnv } from '@/app/backend/backend-origin';
import { resetBackendEndpoint } from '@/modules/auth/services/endpoint-session';
import { authRoutes } from '@volt/contracts/modules/auth/routes';
import { useForm } from '@pollium/readable-react/forms/useForm';
import { call } from '@pollium/readable-react/http/call';
import { useQuery } from '@pollium/readable-react/query/useQuery';
import { session } from '@pollium/readable-react/session/session';
import { sileo } from 'sileo';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { FormEvent } from 'react';
import type { AuthSession, OAuthProviderId } from '@volt/contracts/modules/auth/domain';
import type { SignInValues } from './sign-in-form';

enum SignInStep {
    Email = 'email',
    Password = 'password',
    Register = 'register'
}

interface StepTitle {
    title: string;
    subtitle: string;
}

const stepTitles: Record<SignInStep, StepTitle> = {
    [SignInStep.Email]: {
        title: 'Sign In or Join Now!',
        subtitle: 'Login or create your account.'
    },
    [SignInStep.Password]: {
        title: 'Welcome back',
        subtitle: 'Enter your password to continue.'
    },
    [SignInStep.Register]: {
        title: 'Create Account',
        subtitle: 'Enter your details to get started.'
    }
};

// What each step says when its request fails for a reason no field holds.
const stepFailures: Record<SignInStep, { title: string; description: string }> = {
    [SignInStep.Email]: {
        title: 'Could not verify email',
        description: 'Please check your connection and try again.'
    },
    [SignInStep.Password]: {
        title: 'Sign in failed',
        description: 'Please check your credentials and try again.'
    },
    [SignInStep.Register]: {
        title: 'Registration failed',
        description: 'Please check your details and try again.'
    }
};

const MIN_PASSWORD_LENGTH = 8;

const getNextDestination = (): string => {
    return resolvePostAuthDestination({
        queryNext: new URLSearchParams(window.location.search).get('next')
    });
};

// Starting the session is what signs in: the guest page's guard then sends the user on to `next`.
const startSession = ({ token }: AuthSession): void => {
    clearPostAuthDestination();
    session.start(token);
};

const OAUTH_FAILED = 'We could not complete sign in with your provider. Please try again.';

// A provider sign-in that failed comes back here with `?error=<code>`; what it says stays until the
// next attempt, and the code leaves the address so a reload does not repeat it.
const useOAuthFailure = (): string | null => {
    const [params, setParams] = useSearchParams();
    const code = params.get('error');
    const [message] = useState(() => {
        if (!code) return null;
        const copy = authCopy.codes[code];
        if (copy === undefined) return OAUTH_FAILED;
        return typeof copy === 'function' ? copy() : copy;
    });

    useEffect(() => {
        if (!code) return;
        setParams((current) => {
            current.delete('error');
            return current;
        }, { replace: true });
    }, [code, setParams]);

    return message;
};

// What the server refuses about a field is said on that field: a wrong password is the password's.
const FIELD_OF_CODE = {
    'Auth::CredentialsInvalid': 'password'
} as const;

const SignInTemplate = () => {
    const { step, goTo } = useStepper<SignInStep>(SignInStep.Email);
    const oauthFailure = useOAuthFailure();
    const availableProviders = useQuery(authRoutes.oauthProviders, undefined, { staleMs: Infinity }).data?.providers ?? [];

    const form = useForm<SignInValues>({
        initial: {
            email: '',
            fullName: '',
            password: '',
            passwordConfirm: ''
        },
        // An existing account may have a password from before the length rule; only a new one is held to it.
        validate: (values) => fieldChecks({
            email: !values.email.trim() && 'Enter your email address',
            fullName: !values.fullName.trim() && 'Enter your name',
            password: (!values.password && 'Enter your password')
                || (step === SignInStep.Register && values.password.length < MIN_PASSWORD_LENGTH && `At least ${MIN_PASSWORD_LENGTH} characters`),
            passwordConfirm: values.passwordConfirm !== values.password && 'The passwords do not match'
        }),
        copy: authCopy,
        fieldOf: FIELD_OF_CODE,
        onFail: (error) => {
            // The field errors the server answered, and the codes said on a field, are already there.
            if (isApiError(error) && (Object.keys(error.fields).length > 0 || error.code in FIELD_OF_CODE)) return;

            reportError(error, {
                surface: ErrorSurface.Toast,
                fallbackTitle: stepFailures[step].title,
                fallbackDescription: stepFailures[step].description,
                copy: authCopy
            });
        }
    });

    const handleOAuthRedirect = (provider: OAuthProviderId) => {
        // The server sends the browser back with the token alone, so the destination waits here.
        const destination = getNextDestination();
        setPostAuthDestination(destination);

        const callbackUrl = new URL(buildBackendUrl(`/api/auth/${provider}`));
        callbackUrl.searchParams.set('next', destination);
        window.location.href = callbackUrl.toString();
    };

    const submitEmail = async ({ email }: SignInValues) => {
        const { exists } = await call(authRoutes.checkEmail, { path: { email: email.trim() } });
        goTo(exists ? SignInStep.Password : SignInStep.Register);
    };

    const submitPassword = async ({ email, password }: SignInValues) => {
        const result = await call(authRoutes.signIn, { body: { email: email.trim(), password } });
        sileo.success({
            title: 'Signed in successfully',
            description: `Welcome back, ${result.user.firstName}!`
        });
        startSession(result);
    };

    const submitRegistration = async ({ email, fullName, password }: SignInValues) => {
        const [firstName, ...rest] = fullName.trim().split(/\s+/);
        const result = await call(authRoutes.signUp, {
            body: {
                email: email.trim(),
                firstName,
                lastName: rest.join(' '),
                password
            }
        });
        sileo.success({
            title: 'Account created',
            description: `Welcome, ${result.user.firstName}!`
        });
        startSession(result);
    };

    const handleSubmit = (event?: FormEvent) => {
        if (step === SignInStep.Email) {
            form.handleSubmit(event, { fields: ['email'], submit: submitEmail });
            return;
        }

        if (step === SignInStep.Password) {
            form.handleSubmit(event, { fields: ['password'], submit: submitPassword });
            return;
        }

        form.handleSubmit(event, { fields: ['fullName', 'password', 'passwordConfirm'], submit: submitRegistration });
    };

    const { title, subtitle } = stepTitles[step];

    const goBack = () => {
        goTo(SignInStep.Email);
    };

    let stepContent = (
        <EmailStep
            form={form}
            onSubmit={handleSubmit}
            onOAuth={handleOAuthRedirect}
            availableProviders={availableProviders} />
    );

    if (step === SignInStep.Password) {
        stepContent = (
            <PasswordStep
                form={form}
                onSubmit={handleSubmit}
                onBack={goBack} />
        );
    }

    if (step === SignInStep.Register) {
        stepContent = (
            <RegisterStep
                form={form}
                onSubmit={handleSubmit}
                onBack={goBack} />
        );
    }

    return (
        <main className='flex min-h-dvh items-center justify-center bg-background px-4 py-18' aria-labelledby='sign-in-form-title'>
            <div className='flex w-full max-w-sm flex-col gap-6'>
                {/* Keyed by step, so each step rises in with its own title. */}
                <div key={step} className='flex flex-col gap-6 animate-in fade-in-0 slide-in-from-bottom-3 duration-280 ease-out-fluid'>
                    <header className='flex flex-col gap-2'>
                        <h1 className='text-3xl font-semibold tracking-[-0.03em] text-foreground' id='sign-in-form-title'>{title}</h1>
                        <p className='text-base text-muted'>{subtitle}</p>
                    </header>
                    {oauthFailure && step === SignInStep.Email && (
                        <p className='rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger' role='alert'>{oauthFailure}</p>
                    )}
                    {stepContent}
                </div>

                <div className='flex flex-col items-center gap-3'>
                    <p className='text-center text-xs text-muted'>
                        By continuing with email or a social provider, you agree to our{' '}
                        <span className='text-foreground'>Terms</span> and{' '}
                        <span className='text-foreground'>Privacy Policy</span>.
                    </p>

                    {!isEndpointPinnedByEnv() && (
                        <Button
                            variant='ghost'
                            size='sm'
                            onPress={() => void resetBackendEndpoint()}
                        >
                            Change server
                        </Button>
                    )}
                </div>
            </div>
        </main>
    );
};

export default SignInTemplate;
