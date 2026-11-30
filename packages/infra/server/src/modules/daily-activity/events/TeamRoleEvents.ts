import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import { ActivityType } from '@volt/contracts/modules/daily-activity/domain';
import dailyActivityService from '@modules/daily-activity/services/DailyActivityService';

@DefineEventGroup('team-role')
export default class TeamRoleEvents {
    @Event('created')
    async teamRoleCreated({ teamId, userId, name }: EventMap['team-role.created']) {
        await dailyActivityService.recordActivity(teamId, userId, ActivityType.RoleCreation, `Created role "${name}"`);
    }

    @Event('deleted')
    async teamRoleDeleted({ teamId, userId, roleName }: EventMap['team-role.deleted']) {
        await dailyActivityService.recordActivity(teamId, userId, ActivityType.RoleDeletion, `Deleted role "${roleName}"`);
    }
}
