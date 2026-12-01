import '@/shared/ui/assets/stylesheets/fonts.css';

import '@/shared/ui/assets/stylesheets/index.css';
import '@/shared/ui/assets/stylesheets/scroll-shadow.css';
import 'sileo/styles.css';
import { boot, booting } from '@/app/boot';
import AppFrame from '@/app/frame/AppFrame';
import AppRoot from '@/app/frame/AppRoot';
import ProtectedFrame from '@/app/frame/ProtectedFrame';
import { guards } from '@/app/guards';
import { followSession } from '@/app/session-effects';
import { withViewTransitions } from '@/app/view-transitions';
import { webOptions } from '@/app/web-options';
import NotFoundState from '@/shared/ui/components/NotFoundState';
import PagePending from '@/shared/ui/components/PagePending';
import { ensureApplicationStoreCleanupsRegistered } from '@/shared/utils/application-store-cleanups';
import { requestIdleCallbackHandle } from '@/shared/ui/utils/idle-callback';
import { mount } from '@pollium/readable-react/app/mount';

requestIdleCallbackHandle(() => {
    void import('invokers-polyfill');
}, {
    timeoutMs: 1200,
    fallbackDelayMs: 250
});

type VoltBridge = { on?: (channel: string, cb: (payload: { maximized: boolean }) => void) => () => void };
// The desktop app's preload exposes it before the page's scripts run.
const voltBridge = (window as unknown as { volt?: VoltBridge }).volt;

if (navigator.userAgent.includes('Electron') || voltBridge) {
    document.documentElement.dataset.voltDesktop = 'true';

    voltBridge?.on?.('window:state', ({ maximized }) => {
        if (maximized) {
            document.documentElement.dataset.voltMaximized = 'true';
        } else {
            delete document.documentElement.dataset.voltMaximized;
        }
    });
}

ensureApplicationStoreCleanupsRegistered();
followSession();

const router = mount({
    ...webOptions,
    pages: import.meta.glob('/src/modules/*/pages/**/{index,layout}.tsx'),
    meta: import.meta.glob('/src/modules/*/pages/**/meta.ts', { import: 'meta', eager: true }),
    frame: AppFrame,
    layout: ProtectedFrame,
    notFound: NotFoundState,
    pending: <PagePending />,
    signIn: '/auth/sign-in',
    home: '/dashboard',
    guards,
    boot,
    booting,
    wrap: (app) => <AppRoot>{app}</AppRoot>,
    // withViewTransitions decides per navigation instead.
    router: { useTransitions: false }
});

withViewTransitions(router);
