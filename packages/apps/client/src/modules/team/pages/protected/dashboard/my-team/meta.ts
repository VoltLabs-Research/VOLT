import { DashboardNavigationIconKey, DashboardNavigationSection } from '@/app/page-meta';
import { TeamArea } from '@volt/contracts/modules/team/access';
import { readAccess } from '@/modules/team/utils/team/team-access';
import type { PageMeta } from '@pollium/readable-react/pages/meta';

export const meta: PageMeta = {
    title: 'My Team',
    nav: { section: DashboardNavigationSection.Secondary, label: 'My Team', order: 1, icon: DashboardNavigationIconKey.MyTeam, disabledReason: 'You do not have permission to view team details.' },
    access: [readAccess(TeamArea.Team)],
    multiTenantOnly: true
};
