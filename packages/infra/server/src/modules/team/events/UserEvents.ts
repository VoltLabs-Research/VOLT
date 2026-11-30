import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import TeamMember from '@modules/team/models/TeamMember';

@DefineEventGroup('user')
export default class UserEvents{
    @Event('deleted')
    async deleteMemberships({ userId }: EventMap['user.deleted']){
        await TeamMember.delete({ user: userId });
    }
}
