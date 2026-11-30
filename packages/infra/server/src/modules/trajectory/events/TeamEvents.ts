import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import { cascadeDeleteEach } from '@shared/events/cascadeDeleteEach';
import Trajectory from '@modules/trajectory/models/Trajectory';
import trajectoryCatalogService from '@modules/trajectory/services/trajectory/TrajectoryCatalogService';

@DefineEventGroup('team')
export default class TeamEvents {
    @Event('deleted')
    async deleteTeamTrajectories({ teamId, userId }: EventMap['team.deleted']) {
        const trajectories = await Trajectory.find({
            where: { team: teamId },
            select: { id: true }
        });
        await cascadeDeleteEach({
            label: 'TrajectoryEvents',
            ids: trajectories.map((trajectory) => trajectory.id),
            deleteOne: async (trajectoryId) => {
                await trajectoryCatalogService.deleteById({
                    trajectoryId,
                    teamId,
                    userId
                });
            }
        });
    }
}
