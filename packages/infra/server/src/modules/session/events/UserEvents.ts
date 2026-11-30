import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import Session from '@modules/session/models/Session';

@DefineEventGroup('user')
export default class UserEvents {
    @Event('deleted')
    async deleteUserSessions({ userId }: EventMap['user.deleted']) {
        await Session.delete({ user: userId });
    }
}
