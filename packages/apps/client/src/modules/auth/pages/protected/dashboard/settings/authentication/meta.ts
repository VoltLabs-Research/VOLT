import { DashboardNavigationIconKey, DashboardNavigationSection } from '@/app/page-meta';
import type { PageMeta } from '@pollium/readable-react/pages/meta';

export const meta: PageMeta = {
    title: 'Authentication Settings',
    nav: { section: DashboardNavigationSection.Settings, label: 'Authentication', order: 2, icon: DashboardNavigationIconKey.SettingsAuthentication },
    multiTenantOnly: true
};
