import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import { deleteConversations } from '@modules/ai/services/conversation-cleanup';

@DefineEventGroup('user')
export default class UserEvents{
    @Event('deleted')
    async deleteUserConversations({ userId }: EventMap['user.deleted']){
        await deleteConversations({ userId });
    }
}
