import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import { deleteConversations } from '@modules/ai/services/conversation-cleanup';

@DefineEventGroup('team')
export default class TeamEvents{
    @Event('deleted')
    async deleteTeamConversations({ teamId }: EventMap['team.deleted']){
        await deleteConversations({ teamId });
    }
}
