import { DashboardNavigationIconKey, DashboardNavigationSection } from '@/app/page-meta';
import { TeamArea } from '@volt/contracts/modules/team/access';
import { readAccess } from '@/modules/team/utils/team/team-access';
import type { PageMeta } from '@pollium/readable-react/pages/meta';

export const meta: PageMeta = {
    title: 'Whiteboards',
    nav: { section: DashboardNavigationSection.Secondary, label: 'Whiteboards', order: 4, icon: DashboardNavigationIconKey.Whiteboards, disabledReason: 'You do not have permission to view whiteboards.' },
    access: [readAccess(TeamArea.Whiteboard)]
};
