import { DashboardNavigationIconKey, DashboardNavigationSection } from '@/app/page-meta';
import type { PageMeta } from '@pollium/readable-react/pages/meta';

export const meta: PageMeta = {
    title: 'Secret Keys',
    nav: { section: DashboardNavigationSection.Settings, label: 'Secret Keys', order: 5, icon: DashboardNavigationIconKey.SecretKeys },
    permissions: ['team-secret-key:read']
};
