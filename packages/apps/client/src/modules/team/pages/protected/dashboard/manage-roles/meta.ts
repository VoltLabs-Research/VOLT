import { DashboardNavigationIconKey, DashboardNavigationSection } from '@/app/page-meta';
import type { PageMeta } from '@pollium/readable-react/pages/meta';

export const meta: PageMeta = {
    title: 'Manage Roles',
    nav: { section: DashboardNavigationSection.Secondary, label: 'Manage Roles', order: 2, icon: DashboardNavigationIconKey.ManageRoles, disabledReason: 'You do not have permission to view role management.' },
    permissions: ['team-role:read'],
    multiTenantOnly: true
};
