import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import { cascadeDeleteEach } from '@shared/events/cascadeDeleteEach';
import PipelineRunEntity from '@modules/plugin/models/PipelineRun';
import PluginEntity from '@modules/plugin/models/Plugin';
import pluginCrudService from '@modules/plugin/services/plugin/PluginCrudService';

@DefineEventGroup('team')
export default class TeamEvents {
    @Event('deleted')
    async deleteTeamPlugins({ teamId }: EventMap['team.deleted']) {
        const plugins = await PluginEntity.find({
            where: { team: teamId },
            select: { id: true }
        });

        await cascadeDeleteEach({
            label: 'PluginEvents',
            ids: plugins.map((plugin) => plugin.id),
            deleteOne: async (pluginId) => {
                await pluginCrudService.deletePluginById(pluginId, teamId);
            }
        });
    }

    @Event('deleted')
    async deleteTeamPipelineRuns({ teamId }: EventMap['team.deleted']) {
        await PipelineRunEntity.delete({ team: teamId });
    }
}
