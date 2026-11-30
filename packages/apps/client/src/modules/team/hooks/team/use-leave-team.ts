import useTeamData from '@/modules/team/hooks/team/use-team-data';
import { resetTeamScopedApplicationState, useTeamStore } from '@/modules/team/store/team/use-team-store';
import { runAction } from '@/shared/ui/actions/run-action';
import { confirm, ConfirmActionTone } from '@/shared/ui/hooks/use-confirm';
import { createPromiseToastOptions } from '@/shared/ui/utils/toast-options';
import { teamCopy } from '@/modules/team/i18n/errors';
import { teamRoutes } from '@volt/contracts/modules/team/routes';
import { setData } from '@pollium/readable-react/query/data';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { useCallback } from 'react';

const LEAVE_TEAM_TOAST_OPTIONS = createPromiseToastOptions({
    loading: 'Leaving team...',
    success: 'Left team successfully',
    error: 'Failed to leave team'
});

export default function useLeaveTeam() {
    const { teams } = useTeamData();
    // The team leaves the list at once; the DELETE refreshes /api/teams, and a refusal puts it back.
    const leaveTeamMutation = useMutation(teamRoutes.leave, {
        optimistic: (_, { path }) => setData(teamRoutes.listUserTeams, {}, (current) => current?.filter((team) => team._id !== path.teamId))
    });

    return useCallback(async (teamId: string, teamName?: string) => {
        const isConfirmed = await confirm({
            title: `Leave ${teamName ?? 'this team'}?`,
            description: 'You will lose access to this team until someone invites you again.',
            confirmText: 'Leave team',
            cancelText: 'Stay',
            tone: ConfirmActionTone.Danger
        });
        if (!isConfirmed) return;

        await runAction({
            action: () => leaveTeamMutation.run({ path: { teamId } }),
            toast: { ...LEAVE_TEAM_TOAST_OPTIONS, copy: teamCopy },
            afterSuccess: () => {
                const state = useTeamStore.getState();
                if (state.selectedTeamId !== teamId) return;

                const nextTeam = teams.find((team) => team._id !== teamId) ?? null;
                resetTeamScopedApplicationState();
                state.setSelectedTeamId(nextTeam?._id ?? null);
            }
        });
    }, [leaveTeamMutation, teams]);
}
