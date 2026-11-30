import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import SecretKey from '@modules/team/models/SecretKey';
import SecretKeyUsageLog from '@modules/team/models/SecretKeyUsageLog';
import TeamAIIntegration from '@modules/team/models/TeamAIIntegration';
import TeamInvitation from '@modules/team/models/TeamInvitation';
import TeamMember from '@modules/team/models/TeamMember';
import TeamRole from '@modules/team/models/TeamRole';
import CatalogFolder from '@shared/persistence/models/CatalogFolder';

@DefineEventGroup('team')
export default class TeamEvents{
    @Event('deleted')
    async deleteTeamScopedRecords({ teamId }: EventMap['team.deleted']){
        const filter = { team: teamId };

        await SecretKeyUsageLog.delete(filter);
        await SecretKey.delete(filter);
        await TeamInvitation.delete(filter);
        await TeamMember.delete(filter);
        await TeamAIIntegration.delete(filter);
        await TeamRole.delete(filter);
    }

    @Event('deleted')
    async deleteCatalogFolders({ teamId }: EventMap['team.deleted']){
        await CatalogFolder.delete({ team: teamId });
    }
}
