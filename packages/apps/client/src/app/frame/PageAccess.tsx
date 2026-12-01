import PagePending from '@/shared/ui/components/PagePending';
import AccessDenied from '@/shared/ui/components/AccessDenied';
import RecoveryState, { RecoveryStateTone } from '@/shared/ui/components/RecoveryState';
import useTeamAccess from '@/modules/team/hooks/team/use-team-access';
import { useTeamStore } from '@/modules/team/store/team/use-team-store';
import { roleNeededFor } from '@/modules/team/utils/team/team-access';
import { teamCopy } from '@/modules/team/i18n/errors';
import { resolveErrorTitle } from '@/shared/errors/core/report-error';
import { usePageMeta } from '@pollium/readable-react/pages/meta';
import type { ReactNode } from 'react';

interface PageAccessProps {
    children: ReactNode;
};

/**
 * Draws the open page only for a user whose role in the team meets what its meta names, and an
 * access-denied state in its place otherwise, at the same address. A refresh of the role keeps the
 * page on screen.
 */
const PageAccess = ({ children }: PageAccessProps) => {
    const meta = usePageMeta();
    const selectedTeamId = useTeamStore((state) => state.selectedTeamId);
    const hasHydratedSelection = useTeamStore((state) => state.hasHydratedSelection);
    const { meets, isScopeReady, error, reload } = useTeamAccess();
    const requirements = meta?.access ?? [];

    if (requirements.length === 0) {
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
        // The role is all a refusal or the page is decided by, so a role that could not be read
        // says so, rather than waiting on it.
        return error ? (
            <RecoveryState
                title='Could not load your role in this team'
                description={resolveErrorTitle(error, 'Check your connection and try again.', teamCopy)}
                tone={RecoveryStateTone.Error}
                onRetry={reload}
            />
        ) : <PagePending />;
    }

    if (!meets(requirements)) {
        return <AccessDenied requiredRole={roleNeededFor(requirements)} />;
    }

    return <>{children}</>;
};

export default PageAccess;
