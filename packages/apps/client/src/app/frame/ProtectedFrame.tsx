import PageAccess from '@/app/frame/PageAccess';
import { useTeamClustersQuery } from '@/modules/cluster/hooks/team-cluster/queries';
import { hasUsableTeamCluster } from '@/modules/cluster/utils/is-team-cluster-usable';
import { useTeamsQuery } from '@/modules/team/hooks/team/queries';
import { useSelectedTeamId } from '@/modules/team/hooks/team/use-selected-team';
import { recheckGuards } from '@pollium/readable-react/pages/guards';
import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';

const isDashboardPath = (pathname: string): boolean => pathname === '/dashboard' || pathname.startsWith('/dashboard/');

// The guards read the selected team, the teams and their clusters outside React; whatever changes
// them (a team deleted or joined, a cluster disconnected) has them look again.
const useGuardRechecks = (): void => {
    const selectedTeamId = useSelectedTeamId();
    const teamCount = useTeamsQuery().data?.length;
    const clusters = useTeamClustersQuery(selectedTeamId ?? '').data;
    const hasUsableCluster = clusters ? hasUsableTeamCluster(clusters.items) : undefined;

    useEffect(() => {
        recheckGuards();
    }, [selectedTeamId, teamCount, hasUsableCluster]);
};

/**
 * The frame of every protected page. The dashboard checks its pages' permissions inside its own
 * frame, so a refusal keeps its navigation; every other protected page is checked here.
 */
const ProtectedFrame = () => {
    useGuardRechecks();
    const { pathname } = useLocation();

    return isDashboardPath(pathname) ? <Outlet /> : (
        <PageAccess>
            <Outlet />
        </PageAccess>
    );
};

export default ProtectedFrame;
