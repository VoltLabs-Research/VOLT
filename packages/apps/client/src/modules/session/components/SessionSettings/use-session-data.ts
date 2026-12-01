import { REVOKE_ALL_MODAL_ID } from '@/modules/session/contracts/modal-ids';
import { closeModal, openModal } from '@/shared/ui/modal/use-modal-store';
import { confirmAction, ConfirmActionTone } from '@/shared/ui/hooks/use-confirm';
import { sessionCopy } from '@/modules/session/i18n/errors';
import { showPromise } from '@/shared/ui/hooks/toast';
import { sessionRoutes } from '@volt/contracts/modules/session/routes';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { useQuery } from '@pollium/readable-react/query/useQuery';
import type { ActiveSession } from '@volt/contracts/modules/session/domain';

const LOGIN_ACTIVITY_LIMIT = 20;

const useSessionData = () => {
    const activeSessions = useQuery(sessionRoutes.getActiveSessions);
    const loginActivity = useQuery(sessionRoutes.getLoginActivity, { query: { limit: LOGIN_ACTIVITY_LIMIT } });
    // A DELETE refreshes what is above its path: /api/sessions for one session, only /api for all of them.
    const revokeSession = useMutation(sessionRoutes.revokeSession);
    const revokeAllSessions = useMutation(sessionRoutes.revokeAllSessions, { invalidates: [sessionRoutes.getActiveSessions] });

    const sessions = activeSessions.data ?? [];

    const closeRevokeAllSessionsModal = () => {
        closeModal(REVOKE_ALL_MODAL_ID);
    };

    const revoke = async (session: ActiveSession) => {
        const confirmed = await confirmAction({
            title: 'Revoke this session?',
            description: `${session.browser} on ${session.os} (${session.ip}) will be logged out immediately and must authenticate again.`,
            confirmText: 'Revoke',
            tone: ConfirmActionTone.Danger
        });

        if (!confirmed) return;

        await showPromise(revokeSession.run({ path: { sessionId: session._id } }), {
            loading: { title: 'Revoking session...' },
            success: { title: 'Session revoked' },
            error: { title: 'Failed to revoke session' },
            copy: sessionCopy
        });
    };

    const revokeAllOtherSessions = async () => {
        await showPromise(revokeAllSessions.run(), {
            loading: { title: 'Revoking all other sessions...' },
            success: { title: 'All other sessions revoked' },
            error: { title: 'Failed to revoke sessions' },
            copy: sessionCopy
        });

        closeRevokeAllSessionsModal();
    };

    return {
        activeSessions,
        loginActivity,
        otherSessionsCount: sessions.filter((session) => !session.isCurrent).length,
        isRevoking: revokeSession.loading || revokeAllSessions.loading,
        openRevokeAllSessionsModal: () => openModal(REVOKE_ALL_MODAL_ID),
        closeRevokeAllSessionsModal,
        revokeSession: revoke,
        revokeAllOtherSessions
    };
};

export default useSessionData;
