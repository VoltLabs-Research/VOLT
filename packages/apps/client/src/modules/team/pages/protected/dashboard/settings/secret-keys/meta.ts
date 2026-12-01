import { DashboardNavigationIconKey, DashboardNavigationSection } from '@/app/page-meta';
import { TeamArea } from '@volt/contracts/modules/team/access';
import { readAccess } from '@/modules/team/utils/team/team-access';
import type { PageMeta } from '@pollium/readable-react/pages/meta';

export const meta: PageMeta = {
    title: 'Secret Keys',
    nav: { section: DashboardNavigationSection.Settings, label: 'Secret Keys', order: 5, icon: DashboardNavigationIconKey.SecretKeys },
    access: [readAccess(TeamArea.TeamSecretKey)]
};
