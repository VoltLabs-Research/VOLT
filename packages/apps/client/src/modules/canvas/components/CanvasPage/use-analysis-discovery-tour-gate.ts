import { useCurrentUser } from '@/modules/auth/hooks/use-current-user';
import { useSession } from '@pollium/readable-react/session/session';
import { useLocation } from 'react-router-dom';

import type { Analysis } from '@volt/contracts/modules/analysis/domain';

interface AnalysisDiscoveryTourGateParams {
    analyses: Analysis[];
    isAnalysesLoading: boolean;
    isSceneInteractive: boolean;
}

const useAnalysisDiscoveryTourGate = ({
    analyses,
    isAnalysesLoading,
    isSceneInteractive
}: AnalysisDiscoveryTourGateParams) => {
    const location = useLocation();
    const currentUser = useCurrentUser();
    const signedIn = useSession() !== null;

    const cameFromDiscoverTeam = (location.state as { entry?: string } | null)?.entry === 'discover-team';
    const isIdentityReady = !signedIn || Boolean(currentUser?._id);

    return {
        enabled: isSceneInteractive
            && cameFromDiscoverTeam
            && isIdentityReady
            && !isAnalysesLoading
            && analyses.length > 0,
        storageScopeId: currentUser?._id ?? 'anonymous'
    };
};

export default useAnalysisDiscoveryTourGate;
