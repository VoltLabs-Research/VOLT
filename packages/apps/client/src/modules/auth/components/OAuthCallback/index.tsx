import { authCopy } from '@/modules/auth/i18n/errors';
import Loader from '@/shared/ui/components/Loader';
import {
    clearPostAuthDestination,
    resolvePostAuthDestination
} from '@/modules/auth/services/post-auth-destination-storage';
import { resolveErrorTitle } from '@/shared/errors/core/report-error';
import { authRoutes } from '@volt/contracts/modules/auth/routes';
import { call } from '@pollium/readable-react/http/call';
import { session } from '@pollium/readable-react/session/session';
import { Button } from '@heroui/react';
import { Check } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

const DEFAULT_OAUTH_ERROR_MESSAGE = 'We could not complete sign in with your provider. Please try again.';

// A public page, not a guest one: a guest page leaves for `next` the moment a session starts, and the
// provider sends the user back without it, so this page starts the session and goes where they meant to.
const OAuthCallbackTemplate = () => {
    const navigate = useNavigate();
    const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
    const [errorMessage, setErrorMessage] = useState(DEFAULT_OAUTH_ERROR_MESSAGE);
    const redirectTimeoutReference = useRef<number | null>(null);

    const params = useMemo(() => new URLSearchParams(window.location.search), []);
    const next = useMemo(() => resolvePostAuthDestination({
        queryNext: params.get('next')
    }), [params]);
    const signInRedirectPath = `/auth/sign-in?${new URLSearchParams({
        error: 'oauth_failed',
        next
    }).toString()}`;

    const handleBackToSignIn = () => {
        navigate(signInRedirectPath);
    };

    useEffect(() => {
        let isCancelled = false;

        const handleOAuthCallback = async () => {
            try{
                const token = params.get('token');

                if(!token){
                    throw new Error('No token received from OAuth provider');
                }

                // Checked before the session starts, so a token the server refuses signs nobody in.
                await call(authRoutes.getMyAccount, { headers: { Authorization: `Bearer ${token}` } });
                if (isCancelled) {
                    return;
                }

                setStatus('success');

                redirectTimeoutReference.current = window.setTimeout(() => {
                    clearPostAuthDestination();
                    session.start(token);
                    navigate(next, { replace: true });
                }, 1500);
            }catch(error){
                if (isCancelled) {
                    return;
                }

                setErrorMessage(resolveErrorTitle(error, DEFAULT_OAUTH_ERROR_MESSAGE, authCopy));
                setStatus('error');
            }
        };

        handleOAuthCallback();

        return () => {
            isCancelled = true;

            if (redirectTimeoutReference.current !== null) {
                window.clearTimeout(redirectTimeoutReference.current);
            }
        };
    }, [navigate, next, params]);

    let content = (
        <>
            <Loader size='md' color='current' className='text-muted' />
            <div className='flex flex-col gap-2'>
                <h1 className='text-2xl font-semibold tracking-tight text-foreground'>Authenticating...</h1>
                <p className='text-base text-muted'>Please wait while we verify your credentials.</p>
            </div>
        </>
    );

    if (status === 'success') {
        content = (
            <>
                <Check size={28} className='text-muted' aria-hidden='true' />
                <div className='flex flex-col gap-2'>
                    <h1 className='text-2xl font-semibold tracking-tight text-foreground'>Successfully Authenticated!</h1>
                    <p className='text-base text-muted'>Taking you to your workspace...</p>
                </div>
            </>
        );
    }

    if (status === 'error') {
        content = (
            <>
                <div className='flex flex-col gap-2'>
                    <h1 className='text-2xl font-semibold tracking-tight text-foreground'>Authentication failed</h1>
                    <p className='text-base text-muted'>{errorMessage}</p>
                </div>
                <Button variant='primary' size='sm' onPress={handleBackToSignIn}>Back to sign in</Button>
            </>
        );
    }

    return (
        <main className='flex min-h-dvh items-center justify-center bg-background px-4 py-18'>
            {/* Keyed by status, so each state rises in on its own. */}
            <section
                key={status}
                className='flex w-full max-w-sm flex-col items-center gap-5 text-center animate-in fade-in-0 slide-in-from-bottom-3 duration-280 ease-out-fluid'
                role={status === 'error' ? 'alert' : 'status'}
                aria-live={status === 'error' ? undefined : 'polite'}
            >
                {content}
            </section>
        </main>
    );
};

export default OAuthCallbackTemplate;
