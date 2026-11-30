import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import { cascadeDeleteEach } from '@shared/events/cascadeDeleteEach';
import whiteboardService from '@modules/whiteboards/services/WhiteboardService';
import Whiteboard from '@modules/whiteboards/models/Whiteboard';

@DefineEventGroup('team')
export default class TeamEvents{
    @Event('deleted')
    async deleteTeamWhiteboards({ teamId, userId }: EventMap['team.deleted']){
        const whiteboards = await Whiteboard.find({
            where: { team: teamId },
            select: { id: true }
        });

        await cascadeDeleteEach({
            label: 'WhiteboardEvents',
            ids: whiteboards.map((whiteboard) => whiteboard.id),
            deleteOne: (whiteboardId) => whiteboardService.deleteWhiteboard(teamId, whiteboardId, userId ?? '')
        });
    }
}
