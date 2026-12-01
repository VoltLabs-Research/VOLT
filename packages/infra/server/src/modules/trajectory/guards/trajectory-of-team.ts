import Trajectory from '@modules/trajectory/models/Trajectory';
import type { MiddlewareFn } from '@pollium/readable/http/middleware';
import { parseId } from '@pollium/readable/http/params';
import { TrajectoryErrors } from '@volt/contracts/modules/trajectory/errors';

// The team guard checks the caller against the path's team; this one makes the path's trajectory
// one of that team's, so a member of one team never reaches another team's trajectory through their
// own team's routes. A route without a trajectory in its path is let through.
export const trajectoryOfTeam: MiddlewareFn = async (req) => {
    const { teamId, trajectoryId } = req.params as Record<string, string | undefined>;
    if (!trajectoryId) return;
    if (!teamId) throw TrajectoryErrors.NotFound();

    const owned = await Trajectory.existsBy({
        id: parseId(trajectoryId),
        team: teamId
    });
    if (!owned) throw TrajectoryErrors.NotFound();
};
