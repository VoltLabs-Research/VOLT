import { DashboardNavigationIconKey, DashboardNavigationSection } from '@/app/page-meta';
import { TeamArea } from '@volt/contracts/modules/team/access';
import { readAccess } from '@/modules/team/utils/team/team-access';
import type { PageMeta } from '@pollium/readable-react/pages/meta';

export const meta: PageMeta = {
    title: 'Notebooks',
    nav: { section: DashboardNavigationSection.Main, label: 'Notebooks', order: 2, icon: DashboardNavigationIconKey.Notebooks, disabledReason: 'You do not have permission to view notebooks.' },
    access: [readAccess(TeamArea.Scripting)]
};
