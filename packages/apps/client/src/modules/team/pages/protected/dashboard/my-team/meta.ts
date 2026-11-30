import { DashboardNavigationIconKey, DashboardNavigationSection } from '@/app/page-meta';
import type { PageMeta } from '@pollium/readable-react/pages/meta';

export const meta: PageMeta = {
    title: 'My Team',
    nav: { section: DashboardNavigationSection.Secondary, label: 'My Team', order: 1, icon: DashboardNavigationIconKey.MyTeam, disabledReason: 'You do not have permission to view team details.' },
    permissions: ['team:read'],
    multiTenantOnly: true
};
