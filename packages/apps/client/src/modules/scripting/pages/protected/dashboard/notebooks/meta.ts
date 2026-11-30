import { DashboardNavigationIconKey, DashboardNavigationSection } from '@/app/page-meta';
import type { PageMeta } from '@pollium/readable-react/pages/meta';

export const meta: PageMeta = {
    title: 'Notebooks',
    nav: { section: DashboardNavigationSection.Main, label: 'Notebooks', order: 2, icon: DashboardNavigationIconKey.Notebooks, disabledReason: 'You do not have permission to view notebooks.' },
    permissions: ['plugin:read']
};
