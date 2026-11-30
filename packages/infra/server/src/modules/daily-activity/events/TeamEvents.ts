import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import DailyActivity from '@modules/daily-activity/models/DailyActivity';

@DefineEventGroup('team')
export default class TeamEvents {
    @Event('deleted')
    async deleteTeamActivity({ teamId }: EventMap['team.deleted']) {
        await DailyActivity.delete({ team: teamId });
    }
}
