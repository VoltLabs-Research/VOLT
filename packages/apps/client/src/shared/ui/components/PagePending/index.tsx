import Loader from '@/shared/ui/components/Loader';
import { PagePending as PagePendingKind } from '@/app/page-meta';
import { Skeleton } from '@heroui/react';
import { pageMeta, usePageMeta } from '@pollium/readable-react/pages/meta';
import { createContext, useContext } from 'react';
import { useLocation } from 'react-router-dom';
import type { PageMeta } from '@pollium/readable-react/pages/meta';

/** True below the dashboard's own frame, where a loading page fills only the content area. */
export const DashboardFrameContext = createContext(false);

const isDashboardPath = (pathname: string): boolean => pathname === '/dashboard' || pathname.startsWith('/dashboard/');

const bar = (className: string, key?: number) => <Skeleton key={key} animationType='pulse' className={`rounded-md ${className}`} />;

// A page's heading and a list of rows: what most dashboard pages open with.
const DashboardContentSkeleton = () => (
    <div className='flex w-full flex-col gap-6 px-6 pt-3 pb-8' role='status' aria-label='Loading page'>
        <div className='flex flex-col gap-2'>
            {bar('h-7 w-48')}
            {bar('h-4 w-72 max-w-full')}
        </div>
        <div className='flex flex-col divide-y divide-separator rounded-2xl bg-foreground/4 px-5 py-1'>
            {Array.from({ length: 6 }).map((_, index) => (
                <div key={index} className='flex flex-col gap-2 py-4'>
                    {bar('h-3.5 w-2/5')}
                    {bar('h-3 w-1/4')}
                </div>
            ))}
        </div>
    </div>
);

// The dashboard's rail and surface (DashboardLayout) while the layout itself loads.
const DashboardShellSkeleton = () => (
    <main className='flex h-dvh flex-row bg-background' role='status' aria-label='Loading workspace'>
        <aside className='hidden w-60 shrink-0 flex-col gap-2 px-3 pt-5 lg:flex'>
            {bar('mb-4 h-8 w-32')}
            {Array.from({ length: 8 }).map((_, index) => bar(`h-8 ${index % 3 === 2 ? 'w-3/5' : 'w-4/5'}`, index))}
        </aside>
        <div className='flex min-w-0 flex-1 lg:p-2'>
            <div className='flex min-w-0 flex-1 flex-col overflow-hidden lg:rounded-2xl dark:bg-background'>
                <div className='flex h-14 shrink-0 items-center gap-2 px-4 lg:px-6'>
                    {bar('h-5 w-40')}
                </div>
                <DashboardContentSkeleton />
            </div>
        </div>
    </main>
);

// Sign-in, connect, onboarding and invitations: a centered column with a heading and fields.
const FormSkeleton = () => (
    <main className='flex min-h-dvh items-center justify-center bg-background px-4 py-18' role='status' aria-label='Loading page'>
        <div className='flex w-full max-w-sm flex-col gap-6'>
            <div className='flex flex-col gap-2'>
                {bar('h-9 w-3/4')}
                {bar('h-5 w-1/2')}
            </div>
            <div className='flex flex-col gap-4'>
                {bar('h-5 w-28')}
                {bar('h-10 w-full rounded-xl')}
                {bar('h-10 w-full rounded-xl')}
            </div>
        </div>
    </main>
);

// A page with a layout of its own (the canvas, the plugin builder) has no shape to draw ahead of it.
const ScreenLoader = () => (
    <div className='fixed inset-0 flex items-center justify-center bg-background' role='status' aria-label='Loading'>
        <Loader size='lg' />
    </div>
);

const pendingFor = (pathname: string, meta: PageMeta | undefined, inDashboard: boolean) => {
    if (inDashboard) return <DashboardContentSkeleton />;
    if (isDashboardPath(pathname)) return <DashboardShellSkeleton />;
    if (meta?.pending === PagePendingKind.Form) return <FormSkeleton />;
    return <ScreenLoader />;
};

/** What shows while a page, a layout or a guard is on its way: the shape of what comes. */
const PagePending = () => {
    const { pathname } = useLocation();
    const meta = usePageMeta();
    const inDashboard = useContext(DashboardFrameContext);

    return pendingFor(pathname, meta, inDashboard);
};

/** The same before the router draws, while the app boots. */
export const BootPending = () => {
    const { pathname } = window.location;

    return pendingFor(pathname, pageMeta(pathname), false);
};

export default PagePending;
