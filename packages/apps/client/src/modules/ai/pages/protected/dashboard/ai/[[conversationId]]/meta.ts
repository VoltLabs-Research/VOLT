import { DashboardNavigationIconKey, DashboardNavigationSection } from '@/app/page-meta';
import type { PageMeta } from '@pollium/readable-react/pages/meta';

export const meta: PageMeta = {
    title: 'AI',
    nav: { section: DashboardNavigationSection.Secondary, label: 'VOLT AI', order: 3, icon: DashboardNavigationIconKey.AI, disabledReason: 'You do not have permission to access VOLT AI.' },
    permissions: ['ai-conversation:read']
};
