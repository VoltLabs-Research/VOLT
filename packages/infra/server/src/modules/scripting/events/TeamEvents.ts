import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import { cascadeDeleteEach } from '@shared/events/cascadeDeleteEach';
import ScriptingNotebook from '@modules/scripting/models/ScriptingNotebook';
import scriptingService from '@modules/scripting/services/ScriptingService';

@DefineEventGroup('team')
export default class TeamEvents {
    @Event('deleted')
    async deleteTeamNotebooks({ teamId }: EventMap['team.deleted']) {
        const notebooks = await ScriptingNotebook.find({
            where: { team: teamId },
            select: { id: true }
        });

        await cascadeDeleteEach({
            label: 'ScriptingEvents',
            ids: notebooks.map((notebook) => notebook.id),
            deleteOne: async (notebookId) => {
                await scriptingService.deleteNotebook({
                    notebookId,
                    teamId
                });
            }
        });
    }
}
