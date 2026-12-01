import { localStackMode } from '@/modules/local-stack/services/local-stack-mode';

// Who a public trajectory's link reaches. A local stack serves it from this device's own app or tab,
// which nobody else can open.
export const publicLinkReach = (): string => localStackMode.isEnabled()
    ? 'The link opens this trajectory without signing in, on this device only: its workspace runs here.'
    : 'Anyone with the link can view this trajectory.';
