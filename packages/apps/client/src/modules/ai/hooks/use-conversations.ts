import { useCallback } from 'react';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { useQuery } from '@pollium/readable-react/query/useQuery';
import { aiRoutes } from '@volt/contracts/modules/ai/routes';
import { aiCopy } from '@/modules/ai/i18n/errors';
import { useChatSurfaceStore } from '@/modules/ai/store/use-chat-surface-store';
import useTeamAccess from '@/modules/team/hooks/team/use-team-access';
import { useSelectedTeamId } from '@/modules/team/hooks/team/use-selected-team';
import { ErrorSurface } from '@/shared/contracts/errors';
import { reportError } from '@/shared/errors/core/report-error';
import { showPromise } from '@/shared/ui/hooks/toast';
import type { AIConversation } from '@volt/contracts/modules/ai/domain';
import { TeamAccess, TeamArea } from '@volt/contracts/modules/team/access';

const TITLE_LENGTH = 80;

// The sidebar lists this many of the team's latest conversations.
const LIST_LIMIT = 100;

const titleOf = (text: string): string => {
    const line = text.trim().split('\n')[0] ?? '';
    return line.length > TITLE_LENGTH ? `${line.slice(0, TITLE_LENGTH - 1)}…` : line;
};

const useConversations = () => {
    const teamId = useSelectedTeamId();
    const { can, role, isLoading: isRoleLoading } = useTeamAccess();
    const queueTurn = useChatSurfaceStore((state) => state.queueTurn);
    const canRead = can(TeamArea.AIConversation, TeamAccess.Read);
    const list = useQuery(
        aiRoutes.listConversations,
        { path: { teamId: teamId ?? undefined }, query: { limit: LIST_LIMIT } },
        { enabled: Boolean(teamId) && canRead }
    );
    const canWrite = can(TeamArea.AIConversation, TeamAccess.Write);

    // Each refreshes the team's list, the branch above it. A conversation is addressed under the team
    // that owns it, not the team selected now: switching team must not cut it off from its history.
    const create = useMutation(aiRoutes.createConversation);
    const rename = useMutation(aiRoutes.updateConversation);
    const remove = useMutation(aiRoutes.deleteConversation);

    // Creates the conversation and leaves its first message queued for the session that opens it,
    // which sends it once it has joined: the socket refuses a turn for a conversation not joined.
    const start = useCallback(async (text: string): Promise<AIConversation | null> => {
        if (!teamId || text.trim() === '') return null;

        try {
            const conversation = await create.run({
                path: { teamId },
                body: { title: titleOf(text) }
            });
            queueTurn({
                conversationId: conversation._id,
                text
            });
            return conversation;
        } catch (error: unknown) {
            reportError(error, {
                surface: ErrorSurface.Toast,
                fallbackTitle: 'Failed to start the conversation',
                copy: aiCopy
            });
            return null;
        }
    }, [create, queueTurn, teamId]);

    const renameConversation = useCallback(async (conversation: AIConversation, title: string): Promise<void> => {
        const normalized = title.trim();
        if (!normalized || normalized === conversation.title) return;

        try {
            await rename.run({
                path: { teamId: conversation.teamId, conversationId: conversation._id },
                body: { title: normalized }
            });
        } catch (error: unknown) {
            reportError(error, {
                surface: ErrorSurface.Toast,
                fallbackTitle: 'Failed to rename the conversation',
                copy: aiCopy
            });
        }
    }, [rename]);

    const deleteConversation = useCallback(async (conversation: AIConversation): Promise<void> => {
        await showPromise(remove.run({ path: { teamId: conversation.teamId, conversationId: conversation._id } }), {
            loading: { title: 'Deleting conversation...' },
            success: { title: 'Conversation deleted' },
            error: { title: 'Failed to delete conversation' },
            copy: aiCopy
        });
    }, [remove]);

    return {
        teamId,
        conversations: list.data?.items ?? [],
        // A list that waits for a team, or that the role does not let the user read, is not loading;
        // one that waits for the role to say so is.
        isLoading: Boolean(teamId) && (
            (role === null && isRoleLoading) || (canRead && list.data === null && list.error === undefined)
        ),
        error: list.error ?? null,
        reload: list.reload,
        canCreate: canWrite,
        canUpdate: canWrite,
        canDelete: canWrite,
        isStarting: create.loading,
        start,
        renameConversation,
        deleteConversation
    };
};

export default useConversations;
