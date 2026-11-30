import { DashboardNavigationSection } from '@/app/page-meta';
import { getDashboardNavigationItems } from '@/modules/dashboard/utils/navigation';
import useVisibleNavigationItems from '@/modules/dashboard/hooks/use-visible-navigation-items';

const FALLBACK_SETTINGS_PATH = '/dashboard/settings/general';

// Where "Settings" opens: its first page this workspace shows.
const useDefaultSettingsPath = (): string => {
    const visibleNavigationItems = useVisibleNavigationItems();

    return visibleNavigationItems(getDashboardNavigationItems(DashboardNavigationSection.Settings))[0]?.path ?? FALLBACK_SETTINGS_PATH;
};

export default useDefaultSettingsPath;
