import PagePending from '@/shared/ui/components/PagePending';
import AccessDenied from '@/shared/ui/components/AccessDenied';
import RecoveryState, { RecoveryStateTone } from '@/shared/ui/components/RecoveryState';
import useTeamPermissions from '@/modules/team/hooks/team/use-team-permissions';
import { useTeamStore } from '@/modules/team/store/team/use-team-store';
import { canAccessByPermissions } from '@/modules/team/utils/team/permission-evaluator';
import { RoutePermissionMode } from '@/app/page-meta';
import { usePageMeta } from '@pollium/readable-react/pages/meta';
import type { ReactNode } from 'react';

interface PageAccessProps {
    children: ReactNode;
};

/**
 * Draws the open page only for a user whose team grants the permissions its meta names, and an
 * access-denied state in its place otherwise, at the same address. A refresh of the permissions
 * keeps the page on screen.
 */
const PageAccess = ({ children }: PageAccessProps) => {
    const meta = usePageMeta();
    const selectedTeamId = useTeamStore((state) => state.selectedTeamId);
    const hasHydratedSelection = useTeamStore((state) => state.hasHydratedSelection);
    const { scopedPermissions, isScopeReady, isLoading } = useTeamPermissions();
    const permissions = meta?.permissions ?? [];

    if (permissions.length === 0) {
        return <>{children}</>;
    }

    if (!hasHydratedSelection) {
        return <PagePending />;
    }

    if (!selectedTeamId) {
        return (
            <RecoveryState
                title='Select a workspace to continue'
                description='Choose a team or finish onboarding before opening this page.'
                tone={RecoveryStateTone.Info}
            />
        );
    }

    if (!isScopeReady) {
        return isLoading ? <PagePending /> : (
            <RecoveryState
                title='Preparing workspace access'
                description='We are still loading the permissions for this team. Please wait a moment.'
                tone={RecoveryStateTone.Info}
            />
        );
    }

    const mode = meta?.permissionMode === RoutePermissionMode.All ? 'all' : 'any';
    if (!canAccessByPermissions(scopedPermissions, permissions, mode)) {
        return <AccessDenied />;
    }

    return <>{children}</>;
};

export default PageAccess;
