import { DashboardNavigationIconKey, DashboardNavigationSection } from '@/app/page-meta';
import type { PageMeta } from '@pollium/readable-react/pages/meta';

export const meta: PageMeta = {
    title: 'Session Settings',
    nav: { section: DashboardNavigationSection.Settings, label: 'Sessions', order: 4, icon: DashboardNavigationIconKey.SettingsSessions },
    multiTenantOnly: true
};
