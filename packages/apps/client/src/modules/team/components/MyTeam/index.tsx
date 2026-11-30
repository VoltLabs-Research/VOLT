import { useCurrentUser } from '@/modules/auth/hooks/use-current-user';
import { useSelectedTeam } from '@/modules/team/hooks/team/use-selected-team';
import { useTeamPresenceStore } from '@/modules/team/store/team/use-team-presence-store';
import ActivityHeatmap from '@/modules/daily-activity/components/ActivityHeatmap';
import useDailyActivityData from '@/modules/daily-activity/hooks/use-daily-activity-data';
import { teamMemberCopy } from '@/modules/team/i18n/errors';
import useTeamMemberListingActions from './use-team-member-listing-actions';
import useListingPages from '@/shared/ui/components/DocumentListing/use-listing-pages';
import useSocketRefresh from '@/shared/ui/hooks/use-socket-refresh';
import { teamMemberRoutes } from '@volt/contracts/modules/team/routes';
import useTeamPermissions from '@/modules/team/hooks/team/use-team-permissions';
import useTeamRoleData from '@/modules/team/hooks/role/use-team-role-data';
import DocumentListing from '@/shared/ui/components/DocumentListing';
import EditableTag from '@/shared/ui/components/EditableTag';
import { createTeamMemberColumns } from './member-columns';
import { useMemo } from 'react';
import type { DailyActivity } from '@volt/contracts/modules/daily-activity/domain';
import type { TeamMemberStats } from '@volt/contracts/modules/team/domain';
import { SOCKET_TEAM_MEMBER_EVENTS } from '@/modules/socket/events/team';

const MEMBER_EVENTS = [SOCKET_TEAM_MEMBER_EVENTS.CREATED, SOCKET_TEAM_MEMBER_EVENTS.DELETED, SOCKET_TEAM_MEMBER_EVENTS.LEFT];
const MEMBER_RESOURCES = [teamMemberRoutes.list];

const TEAM_ACTIVITY_LOOKBACK_DAYS = 7;
const TEAM_ACTIVITY_REFRESH_INTERVAL_MS = 10_000;

const buildTimeSpentByUser = (activityData: DailyActivity[]): Map<string, number> => {
    const totalsByUser = new Map<string, number>();

    for (const entry of activityData) {
        // A deleted user's activity has no member to count it for.
        if (entry.user === null) continue;

        const userId = entry.user._id;
        const current = totalsByUser.get(userId) ?? 0;
        totalsByUser.set(userId, current + (entry.minutesOnline || 0));
    }

    return totalsByUser;
};

export default function MyTeamTemplate() {
    const currentUser = useCurrentUser();
    const selectedTeam = useSelectedTeam()!;
    const { canAccess } = useTeamPermissions();
    const canInvite = canAccess(['team-invitation:create']);

    const { roles } = useTeamRoleData({ teamId: selectedTeam._id });
    const rows = useListingPages(teamMemberRoutes.list, { path: { teamId: selectedTeam._id } }, { copy: teamMemberCopy });
    useSocketRefresh(MEMBER_EVENTS, MEMBER_RESOURCES);
    const onlineUserIds = useTeamPresenceStore((state) => state.onlineUserIds);
    const hasPresenceSnapshot = useTeamPresenceStore((state) => state.hasPresenceSnapshot);

    const { activityData } = useDailyActivityData({ scope: 'team' });
    const { activityData: recentActivityData } = useDailyActivityData({
        range: TEAM_ACTIVITY_LOOKBACK_DAYS,
        scope: 'team',
        refreshMs: TEAM_ACTIVITY_REFRESH_INTERVAL_MS
    });
    const timeSpentByUser = useMemo(() => buildTimeSpentByUser(recentActivityData), [recentActivityData]);

    const {
        handleSaveTeamName,
        handleRoleChange,
        getTeamMemberMenuOptions
    } = useTeamMemberListingActions({
        selectedTeam,
        currentUserId: currentUser?._id,
        canInvite
    });

    const roleOptions = useMemo(() => {
        return roles.map((role) => ({
            value: role._id,
            title: role.name,
            description: role.isSystem ? 'System role' : `${role.permissions.length} permissions`
        }));
    }, [roles]);

    const columns = useMemo(() => createTeamMemberColumns({
        selectedTeam,
        currentUserId: currentUser?._id,
        canInvite,
        roleOptions,
        onRoleChange: handleRoleChange,
        onlineUserIds,
        hasPresenceSnapshot,
        timeSpentByUser
    }), [canInvite, currentUser?._id, selectedTeam, roleOptions, handleRoleChange, onlineUserIds, hasPresenceSnapshot, timeSpentByUser]);

    return (
        <div className='h-full'>
            <DocumentListing<TeamMemberStats>
                title={canInvite ? (
                    <EditableTag
                        as='h1'
                        className='text-2xl font-semibold tracking-[-0.01em] text-foreground'
                        onSave={handleSaveTeamName}
                    >
                        {selectedTeam.name}
                    </EditableTag>
                ) : (
                    <h1 className='text-2xl font-semibold tracking-[-0.01em] text-foreground'>{selectedTeam.name}</h1>
                )}
                name='team-members'
                rows={rows}
                columns={columns}
                getMenuOptions={getTeamMemberMenuOptions}
                emptyMessage='No members found in this team.'
                headerActions={<ActivityHeatmap data={activityData} />}
            />
        </div>
    );
};
