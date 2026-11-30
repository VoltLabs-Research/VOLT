import { RoutePermissionMode } from '@/app/page-meta';
import type { PageMeta } from '@pollium/readable-react/pages/meta';

export const meta: PageMeta = {
    title: 'Sub-Listings',
    permissions: ['plugin:read', 'trajectory:read'],
    permissionMode: RoutePermissionMode.All
};
