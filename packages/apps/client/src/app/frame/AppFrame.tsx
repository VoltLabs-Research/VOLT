import { reportHotspotDuration } from '@/app/core/http/utils/trace';
import EndpointGuard from '@/app/frame/EndpointGuard';
import WorkspaceSession from '@/app/frame/WorkspaceSession';
import { ErrorSurface } from '@/shared/contracts/errors';
import { isApiError, reportError, resolveErrorTitle } from '@/shared/errors/core/report-error';
import { runErrorRecoveryCleanup } from '@/shared/utils/app-cleanup-registry';
import { buildErrorPath } from '@/shared/utils/error-routing';
import AppToaster from '@/shared/ui/components/AppToaster';
import ConfirmActionModal from '@/shared/ui/components/ConfirmActionModal';
import ErrorBoundary from '@/shared/ui/components/ErrorBoundary';
import GlobalContextMenu from '@/shared/ui/components/GlobalContextMenu';
import GlobalErrorListener from '@/shared/ui/components/GlobalErrorListener';
import { useFallbackPageTitle } from '@/shared/ui/hooks/use-page-title';
import { useRouteCleanup } from '@/shared/ui/hooks/use-route-cleanup';
import { openedPage } from '@pollium/readable-react/pages/meta';
import { useEffect } from 'react';
import { Outlet, useLocation, useMatches, useNavigate } from 'react-router-dom';
import type { ErrorInfo } from 'react';

const shouldMountWorkspaceGlobals = (pathname: string): boolean => {
    return pathname !== '/' && pathname !== '/error' && pathname !== '/connect' && !pathname.startsWith('/auth/');
};

// Leaving the dashboard leaves what its pages kept in their stores.
const leavesDashboard = (previousPathname: string, nextPathname: string): boolean => (
    !(previousPathname.startsWith('/dashboard') && nextPathname.startsWith('/dashboard'))
);

/**
 * The frame of every page, inside the router: the open page's title, the error boundary that sends
 * a crash to /error, the guard that sends a browser with no server to /connect, the workspace
 * around the pages that work in one, and the context menu.
 */
const AppFrame = () => {
    const location = useLocation();
    const navigate = useNavigate();
    const page = openedPage(useMatches());

    useFallbackPageTitle(page?.meta?.title ?? '');
    useRouteCleanup({ shouldCleanup: leavesDashboard });

    useEffect(() => {
        const startedAt = performance.now();
        const frameId = window.requestAnimationFrame(() => {
            reportHotspotDuration('route.bootstrap', startedAt, {
                path: location.pathname
            });
        });

        return () => {
            window.cancelAnimationFrame(frameId);
        };
    }, [location.pathname]);

    const handleRenderError = (error: Error, info: ErrorInfo) => {
        if (isApiError(error)) {
            reportError(error, { surface: ErrorSurface.Toast });
        }

        const stack = info.componentStack ?? error.stack;

        runErrorRecoveryCleanup(location.pathname, '/error');
        navigate(buildErrorPath(resolveErrorTitle(error), 'render', stack ?? undefined), { replace: true });
    };

    const content = (
        <>
            <GlobalErrorListener />
            <ErrorBoundary onError={handleRenderError}>
                <EndpointGuard>
                    <WorkspaceSession
                        isProtected={page?.tier === 'protected'}
                        opensWorkspace={page?.meta?.workspace === true}
                    />
                    <ConfirmActionModal />
                    <Outlet />
                </EndpointGuard>
            </ErrorBoundary>
            <AppToaster />
        </>
    );

    if (!shouldMountWorkspaceGlobals(location.pathname)) {
        return content;
    }

    return (
        <GlobalContextMenu>
            {content}
        </GlobalContextMenu>
    );
};

export default AppFrame;
