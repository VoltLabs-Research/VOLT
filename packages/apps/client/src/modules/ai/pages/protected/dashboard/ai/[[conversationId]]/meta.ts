import { DashboardNavigationIconKey, DashboardNavigationSection } from '@/app/page-meta';
import { TeamArea } from '@volt/contracts/modules/team/access';
import { readAccess } from '@/modules/team/utils/team/team-access';
import type { PageMeta } from '@pollium/readable-react/pages/meta';

export const meta: PageMeta = {
    title: 'AI',
    nav: { section: DashboardNavigationSection.Secondary, label: 'VOLT AI', order: 3, icon: DashboardNavigationIconKey.AI, disabledReason: 'You do not have permission to access VOLT AI.' },
    access: [readAccess(TeamArea.AIConversation)]
};
