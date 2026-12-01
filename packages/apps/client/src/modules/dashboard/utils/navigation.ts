import { pageList } from '@pollium/readable-react/pages/meta';
import type { DashboardNavigationIconKey, DashboardNavigationSection } from '@/app/page-meta';
import type { TeamAccessRequirement } from '@/modules/team/utils/team/team-access';

export interface DashboardNavigationItem {
    label: string;
    path: string;
    icon?: DashboardNavigationIconKey;
    access?: TeamAccessRequirement[];
    disabledReason?: string;
    multiTenantOnly?: boolean;
    requiresMachine?: boolean;
};

// An entry opens its page without the optional param at its end: /dashboard/ai, not /dashboard/ai/:id?.
const entryPath = (path: string): string => path.replace(/\/:[^/]+\?$/u, '');

/** The dashboard's entries in a section, from the meta of the pages that name one. */
export const getDashboardNavigationItems = (section: DashboardNavigationSection): DashboardNavigationItem[] => {
    return pageList()
        .flatMap(({ path, meta }) => meta?.nav?.section === section ? [{ path, meta, nav: meta.nav }] : [])
        .sort((a, b) => a.nav.order - b.nav.order)
        .map(({ path, meta, nav }) => ({
            label: nav.label,
            path: entryPath(path),
            icon: nav.icon,
            access: meta.access,
            disabledReason: nav.disabledReason,
            multiTenantOnly: meta.multiTenantOnly,
            requiresMachine: meta.requiresMachine
        }));
};
