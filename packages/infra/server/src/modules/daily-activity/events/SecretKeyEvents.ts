import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import { ActivityType } from '@volt/contracts/modules/daily-activity/domain';
import dailyActivityService from '@modules/daily-activity/services/DailyActivityService';

@DefineEventGroup('secret-key')
export default class SecretKeyEvents {
    @Event('created')
    async secretKeyCreated({ teamId, userId, name }: EventMap['secret-key.created']) {
        await dailyActivityService.recordActivity(teamId, userId, ActivityType.SecretKeyCreation, `Created secret key "${name}"`);
    }

    @Event('deleted')
    async secretKeyDeleted({ teamId, userId, secretKeyName }: EventMap['secret-key.deleted']) {
        await dailyActivityService.recordActivity(teamId, userId, ActivityType.SecretKeyDeletion, `Deleted secret key "${secretKeyName}"`);
    }
}
