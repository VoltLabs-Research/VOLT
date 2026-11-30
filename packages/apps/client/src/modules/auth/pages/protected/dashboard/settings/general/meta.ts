import { DashboardNavigationIconKey, DashboardNavigationSection } from '@/app/page-meta';
import type { PageMeta } from '@pollium/readable-react/pages/meta';

export const meta: PageMeta = {
    title: 'General Settings',
    nav: { section: DashboardNavigationSection.Settings, label: 'General', order: 1, icon: DashboardNavigationIconKey.SettingsGeneral }
};
