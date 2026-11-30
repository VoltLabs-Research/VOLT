import { ErrorCodes } from '@core/constants/error-codes';
import Trajectory from '@modules/trajectory/models/Trajectory';
import ApplicationError from '@shared/errors/ApplicationError';
import type { MiddlewareFn } from '@pollium/readable/http/middleware';

// The team guard checks the caller against the path's team; this one makes the path's trajectory
// one of that team's, so a member of one team never reaches another team's trajectory through their
// own team's routes. A route without a trajectory in its path is let through.
export const trajectoryOfTeam: MiddlewareFn = async (req) => {
    const { teamId, trajectoryId } = req.params as Record<string, string | undefined>;
    if (!trajectoryId) return;
    if (!teamId) throw ApplicationError.notFound(ErrorCodes.TRAJECTORY_NOT_FOUND, 'Trajectory not found');

    const owned = await Trajectory.existsBy({
        id: trajectoryId,
        team: teamId
    });
    if (!owned) throw ApplicationError.notFound(ErrorCodes.TRAJECTORY_NOT_FOUND, 'Trajectory not found');
};
