import { RoutePermissionMode } from '@/app/page-meta';
import type { PageMeta } from '@pollium/readable-react/pages/meta';

export const meta: PageMeta = {
    title: 'Plugin Listing',
    permissions: ['plugin:read', 'trajectory:read'],
    permissionMode: RoutePermissionMode.All
};
