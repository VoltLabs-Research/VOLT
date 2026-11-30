import Trajectory from '@modules/trajectory/models/Trajectory';
import { assertTeamMembership } from '@modules/team/services/team/team-membership-guard';
import { TrajectoryErrors } from '@volt/contracts/modules/trajectory/errors';

class TrajectoryAccessGuard{
    async assertReadable(trajectoryId: string, userId?: string): Promise<Trajectory>{
        const trajectory = await Trajectory.findOneBy({ id: trajectoryId });
        if(!trajectory) throw TrajectoryErrors.NotFound();
        if(trajectory.isPublic) return trajectory;

        await assertTeamMembership(trajectory.team, userId);

        return trajectory;
    }
}

export default new TrajectoryAccessGuard();
