import { upsertLoadedTeam } from '@/modules/team/hooks/team/queries';
import { teamCopy, teamMemberCopy } from '@/modules/team/i18n/errors';
import useLeaveTeam from '@/modules/team/hooks/team/use-leave-team';
import { runAction } from '@/shared/ui/actions/run-action';
import { confirm, ConfirmActionTone } from '@/shared/ui/hooks/use-confirm';
import useListingActions from '@/shared/ui/hooks/use-listing-actions';
import { createPromiseToastOptions } from '@/shared/ui/utils/toast-options';
import { LogOut, UserMinus } from 'lucide-react';
import { teamMemberRoutes, teamRoutes } from '@volt/contracts/modules/team/routes';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { useCallback } from 'react';
import type { Team, TeamMemberStats } from '@volt/contracts/modules/team/domain';
import { TeamArea, hasTeamRole, type TeamRole } from '@volt/contracts/modules/team/access';
import { writeAccess } from '@/modules/team/utils/team/team-access';

const LEAVE_TEAM_LABEL = 'Leave team';

const updateTeamNameToastOptions = createPromiseToastOptions({
    loading: 'Updating team name...',
    success: 'Team name updated',
    error: 'Failed to update team name'
});

const updateRoleToastOptions = createPromiseToastOptions({
    loading: 'Updating role...',
    success: 'Member role updated',
    error: 'Failed to update role'
});

const getRemoveMemberToastOptions = (member: TeamMemberStats) => createPromiseToastOptions({
    loading: `Removing ${member.user.firstName}...`,
    success: `${member.user.firstName} removed from team`,
    error: `Failed to remove ${member.user.firstName}`
});

interface UseTeamMemberListingActionsOptions {
    selectedTeam: Team;
    currentUserId?: string;
    actorRole: TeamRole | null;
    canManageMembers: boolean;
}

export default function useTeamMemberListingActions({
    selectedTeam,
    currentUserId,
    actorRole,
    canManageMembers
}: UseTeamMemberListingActionsOptions) {
    const updateTeamMutation = useMutation(teamRoutes.updateById, { onSuccess: upsertLoadedTeam });
    const updateTeamMemberMutation = useMutation(teamMemberRoutes.update);
    const removeTeamMemberMutation = useMutation(teamMemberRoutes.remove);
    const leaveTeam = useLeaveTeam();

    const handleSaveTeamName = useCallback(async (newName: string) => {
        await runAction({
            action: () => updateTeamMutation.run({ path: { teamId: selectedTeam._id }, body: { name: newName } }),
            toast: { ...updateTeamNameToastOptions, copy: teamCopy }
        });
    }, [selectedTeam._id, updateTeamMutation]);

    const handleRoleChange = useCallback(async (memberId: string, role: TeamRole) => {
        await runAction({
            action: () => updateTeamMemberMutation.run({
                path: { teamId: selectedTeam._id, teamMemberId: memberId },
                body: { role }
            }),
            toast: { ...updateRoleToastOptions, copy: teamMemberCopy }
        });
    }, [selectedTeam._id, updateTeamMemberMutation]);

    const handleRemoveMembers = useCallback(async (members: TeamMemberStats[]) => {
        if (!members.length) return;

        const isConfirmed = await confirm({
            title: members.length === 1
                ? `Remove ${members[0].user.firstName} from this team?`
                : `Remove ${members.length} team members?`,
            description: 'This immediately removes access to the team and cannot be undone.',
            confirmText: 'Remove member',
            cancelText: 'Cancel',
            tone: ConfirmActionTone.Danger
        });
        if (!isConfirmed) return;

        for (const member of members) {
            await runAction({
                action: () => removeTeamMemberMutation.run({ path: { teamId: selectedTeam._id, teamMemberId: member._id } }),
                toast: { ...getRemoveMemberToastOptions(member), copy: teamMemberCopy }
            });
        }
    }, [selectedTeam._id, removeTeamMemberMutation]);

    const { getMenuOptions, getSelectionActionOptions } = useListingActions<TeamMemberStats>({
        actions: {
            delete: {
                label: 'Remove from Team',
                icon: UserMinus,
                variant: 'danger',
                handler: ({ item, selectedItems }) => {
                    const targets = selectedItems.length > 1 ? selectedItems : [item];
                    return handleRemoveMembers(targets);
                },
                requiredAccess: writeAccess(TeamArea.TeamMember)
            },
            leave: {
                label: LEAVE_TEAM_LABEL,
                icon: LogOut,
                variant: 'danger',
                scope: 'item',
                handler: () => leaveTeam(selectedTeam._id, selectedTeam.name)
            }
        }
    });

    const getTeamMemberMenuOptions = useCallback((member: TeamMemberStats, selectedMembers: TeamMemberStats[]) => {
        if (!canManageMembers && selectedMembers.length > 1) {
            return [];
        }

        // Nobody removes a member who ranks above them.
        if (selectedMembers.length > 1) {
            if (selectedMembers.some((selected) => !hasTeamRole(actorRole, selected.role))) return [];

            return getSelectionActionOptions(member, selectedMembers)
                .filter((option) => option.label !== LEAVE_TEAM_LABEL);
        }

        const options = getMenuOptions(member, selectedMembers);
        const isSelf = currentUserId === member.user._id;
        if (!isSelf && !hasTeamRole(actorRole, member.role)) return [];

        return options.filter((option) => (option.label === LEAVE_TEAM_LABEL) === isSelf);
    }, [actorRole, canManageMembers, currentUserId, getMenuOptions, getSelectionActionOptions]);

    return {
        handleSaveTeamName,
        handleRoleChange,
        getTeamMemberMenuOptions
    };
}
