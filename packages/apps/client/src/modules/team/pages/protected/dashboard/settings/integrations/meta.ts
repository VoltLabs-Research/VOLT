import { DashboardNavigationIconKey, DashboardNavigationSection } from '@/app/page-meta';
import type { PageMeta } from '@pollium/readable-react/pages/meta';

export const meta: PageMeta = {
    title: 'Integrations Settings',
    nav: { section: DashboardNavigationSection.Settings, label: 'Integrations', order: 3, icon: DashboardNavigationIconKey.SettingsIntegrations }
};
