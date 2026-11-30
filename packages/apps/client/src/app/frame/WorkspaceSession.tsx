import useBrowserToolBridge from '@/modules/ai/hooks/use-browser-tool-bridge';
import useAnalysisStatusSocketSync from '@/modules/analysis/hooks/use-analysis-status-socket-sync';
import { useCurrentUser } from '@/modules/auth/hooks/use-current-user';
import useTeamClusterMetricsSync from '@/modules/cluster/hooks/use-team-cluster-metrics-sync';
import useTeamJobs from '@/modules/jobs/hooks/use-team-jobs';
import useSocketConnectionToast from '@/modules/socket/hooks/use-socket-connection-toast';
import useSocketPageLifecycle from '@/modules/socket/hooks/use-socket-page-lifecycle';
import { refreshSocketSession } from '@/modules/socket/services/socket-auth-session';
import socketService from '@/modules/socket/services/socket-service';
import useTeamActivityHeartbeat from '@/modules/team/hooks/team/use-team-activity-heartbeat';
import useTeamData from '@/modules/team/hooks/team/use-team-data';
import useTeamPresenceSocket from '@/modules/team/hooks/team/use-team-presence-socket';
import useTeamRoomSubscription from '@/modules/team/hooks/team/use-team-room-subscription';
import { useSession } from '@pollium/readable-react/session/session';
import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

const RealtimeEffects = () => {
    useSocketPageLifecycle();
    useTeamJobs();
    useTeamClusterMetricsSync();
    useAnalysisStatusSocketSync();
    useSocketConnectionToast();
    useTeamPresenceSocket();
    useTeamRoomSubscription();
    useTeamActivityHeartbeat();
    useBrowserToolBridge();

    return null;
};

// A protected page keeps the live channel up through a dropped network, a hidden tab or a blur.
const useLiveConnection = (): void => {
    useEffect(() => {
        const ensureSocketConnection = () => {
            socketService.connect().catch(() => undefined);
        };

        const handleVisibilityChange = () => {
            if (document.visibilityState === 'visible') {
                ensureSocketConnection();
            }
        };

        ensureSocketConnection();
        window.addEventListener('online', ensureSocketConnection);
        window.addEventListener('focus', ensureSocketConnection);
        document.addEventListener('visibilitychange', handleVisibilityChange);

        return () => {
            window.removeEventListener('online', ensureSocketConnection);
            window.removeEventListener('focus', ensureSocketConnection);
            document.removeEventListener('visibilitychange', handleVisibilityChange);
        };
    }, []);
};

// The first team made during onboarding joins the socket to its rooms.
const useOnboardingTeamRefresh = (selectedTeamId: string | null): void => {
    const { pathname } = useLocation();
    const previousTeamIdRef = useRef(selectedTeamId);
    const refreshedTeamIdRef = useRef<string | null>(null);
    const isOnboarding = pathname === '/onboarding' || pathname.startsWith('/onboarding/');

    useEffect(() => {
        const previousTeamId = previousTeamIdRef.current;
        previousTeamIdRef.current = selectedTeamId;

        if (!isOnboarding || !selectedTeamId || previousTeamId || refreshedTeamIdRef.current === selectedTeamId) {
            return;
        }

        refreshedTeamIdRef.current = selectedTeamId;
        void refreshSocketSession();
    }, [isOnboarding, selectedTeamId]);
};

const ProtectedLive = ({ selectedTeamId }: { selectedTeamId: string | null }) => {
    useLiveConnection();
    useOnboardingTeamRefresh(selectedTeamId);

    return null;
};

const Workspace = ({ isProtected }: { isProtected: boolean }) => {
    const { selectedTeamId } = useTeamData();
    const user = useCurrentUser();

    return (
        <>
            {user && isProtected && <ProtectedLive selectedTeamId={selectedTeamId} />}
            {user && <RealtimeEffects />}
        </>
    );
};

interface WorkspaceSessionProps {
    isProtected: boolean;
    // A public page that asks for the workspace of whoever is signed in.
    opensWorkspace: boolean;
};

/** The signed-in user's teams and live updates, around the pages that work in them. */
const WorkspaceSession = ({ isProtected, opensWorkspace }: WorkspaceSessionProps) => {
    const signedIn = useSession() !== null;

    if (!signedIn || !(isProtected || opensWorkspace)) {
        return null;
    }

    return <Workspace isProtected={isProtected} />;
};

export default WorkspaceSession;
