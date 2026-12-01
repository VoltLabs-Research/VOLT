import { DashboardNavigationSection } from '@/app/page-meta';
import { getDashboardNavigationItems } from '@/modules/dashboard/utils/navigation';
import { DASHBOARD_NAVIGATION_ICONS } from '@/modules/dashboard/utils/navigation-icons';
import SectionNav from '@/modules/dashboard/components/SectionNav';
import useVisibleNavigationItems from '@/modules/dashboard/hooks/use-visible-navigation-items';
import useTeamAccess from '@/modules/team/hooks/team/use-team-access';
import { roleNeededFor } from '@/modules/team/utils/team/team-access';
import { teamRoleLabel } from '@volt/contracts/modules/team/access';
import { useLocation } from 'react-router-dom';

interface SettingsNavProps {
    active: boolean;
    collapsed: boolean;
}

const SettingsNav = ({ active, collapsed }: SettingsNavProps) => {
    const { pathname } = useLocation();
    const visibleNavigationItems = useVisibleNavigationItems();
    const { meets } = useTeamAccess();

    // A page the role cannot open stays listed, greyed out with the role it needs, as in the app nav.
    const links = visibleNavigationItems(getDashboardNavigationItems(DashboardNavigationSection.Settings)).map((item) => ({
        label: item.label,
        icon: item.icon ? DASHBOARD_NAVIGATION_ICONS[item.icon].inactive : undefined,
        to: item.path,
        isActive: pathname === item.path,
        disabledReason: meets(item.access) ? undefined : `Needs the ${teamRoleLabel(roleNeededFor(item.access ?? []))} role or higher`
    }));

    return (
        <SectionNav
            name='settings'
            title='Settings'
            showTitle={false}
            backLabel='Back to app'
            backTo='/dashboard'
            links={links}
            active={active}
            collapsed={collapsed}
        />
    );
};

export default SettingsNav;
