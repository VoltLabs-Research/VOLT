import { upsertLoadedTeam } from '@/modules/team/hooks/team/queries';
import { teamCopy } from '@/modules/team/i18n/errors';
import { useSelectedTeam, useSelectedTeamId } from '@/modules/team/hooks/team/use-selected-team';
import useTeamAccess from '@/modules/team/hooks/team/use-team-access';
import { runAction } from '@/shared/ui/actions/run-action';
import { ConfirmActionTone } from '@/shared/ui/hooks/use-confirm';
import { createPromiseToastOptions } from '@/shared/ui/utils/toast-options';
import { copyTextToClipboard } from '@/shared/ui/utils/copy-to-clipboard';
import { teamRoutes } from '@volt/contracts/modules/team/routes';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { useCallback } from 'react';
import { TeamAccess, TeamArea } from '@volt/contracts/modules/team/access';

const GENERATE_INVITE_CODE_TOAST_OPTIONS = createPromiseToastOptions({
    loading: 'Generating invite code...',
    success: 'Invite code generated',
    error: 'Failed to generate invite code'
});

const DELETE_INVITE_CODE_TOAST_OPTIONS = createPromiseToastOptions({
    loading: 'Deleting invite code...',
    success: 'Invite code deleted',
    error: 'Failed to delete invite code'
});

const getTeamInviteLink = (inviteCode: string): string => {
    const invitePath = `/team-invitation/code/${inviteCode}`;

    return new URL(invitePath, window.location.origin).toString();
};

export default function useInviteCode() {
    const teamId = useSelectedTeamId();
    const { can } = useTeamAccess();

    const selectedTeam = useSelectedTeam();

    const canManageCode = can(TeamArea.TeamInvitation, TeamAccess.Write);

    // Both refresh /api/teams, the list the invite code is read from; the new code shows before that.
    const generateMutation = useMutation(teamRoutes.generateInviteCode, { onSuccess: upsertLoadedTeam });
    const deleteMutation = useMutation(teamRoutes.deleteInviteCode);

    const handleGenerate = useCallback(async () => {
        if (!teamId) return;
        await runAction({
            action: () => generateMutation.run({ path: { teamId } }),
            toast: { ...GENERATE_INVITE_CODE_TOAST_OPTIONS, copy: teamCopy }
        });
    }, [generateMutation, teamId]);

    const handleDelete = useCallback(async () => {
        if (!teamId) return;
        await runAction({
            action: () => deleteMutation.run({ path: { teamId } }),
            confirm: {
                title: 'Delete this invite code?',
                description: 'Anyone using this code will no longer be able to join the team with it.',
                confirmText: 'Delete code',
                cancelText: 'Keep code',
                tone: ConfirmActionTone.Danger
            },
            toast: { ...DELETE_INVITE_CODE_TOAST_OPTIONS, copy: teamCopy }
        });
    }, [deleteMutation, teamId]);

    const handleCopy = useCallback(async () => {
        if (!selectedTeam?.inviteCode) return;

        await copyTextToClipboard(getTeamInviteLink(selectedTeam.inviteCode), {
            successMessage: 'Invite link copied to clipboard'
        });
    }, [selectedTeam]);

    return {
        inviteCode: selectedTeam?.inviteCode ?? null,
        canManageCode,
        isGenerating: generateMutation.loading,
        isDeleting: deleteMutation.loading,
        handleGenerate,
        handleDelete,
        handleCopy
    };
}
