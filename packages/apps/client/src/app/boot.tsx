import { hasResolvedBackendEndpoint } from '@/app/core/http/utils/backend-origin';
import { restoreSession } from '@/modules/auth/services/restore-session';
import { localStackMode } from '@/modules/local-stack/services/local-stack-mode';
import { BootPending } from '@/shared/ui/components/PagePending';
import { lazy, Suspense } from 'react';

const LocalStackBoot = lazy(() => import('@/modules/local-stack/components/LocalStackBoot'));

let localStackReady = (): void => {};
const localStackStarted = new Promise<void>((resolve) => {
    localStackReady = resolve;
});

/**
 * Before the app first draws: the VOLT a browser runs itself starts, then the session is checked
 * against the server (or a local server's user signed in), so the guards see who is signed in.
 */
export const boot = async (): Promise<void> => {
    if (localStackMode.isEnabled()) {
        await localStackStarted;
    }

    if (hasResolvedBackendEndpoint()) {
        await restoreSession();
    }
};

// The local stack's boot screen reports its phases and starts the stack; it stays up on a failure.
export const booting = localStackMode.isEnabled()
    ? (
        <Suspense fallback={null}>
            <LocalStackBoot onReady={localStackReady} />
        </Suspense>
    )
    : <BootPending />;
