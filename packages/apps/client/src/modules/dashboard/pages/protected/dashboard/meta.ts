import { DashboardNavigationIconKey, DashboardNavigationSection } from '@/app/page-meta';
import type { PageMeta } from '@pollium/readable-react/pages/meta';

export const meta: PageMeta = {
    title: 'Dashboard',
    nav: { section: DashboardNavigationSection.Main, label: 'Dashboard', order: 1, icon: DashboardNavigationIconKey.Dashboard }
};
