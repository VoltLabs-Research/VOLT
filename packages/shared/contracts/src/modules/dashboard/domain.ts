import type { Analysis } from '../analysis/domain';
import type { Plugin } from '../plugin/plugin';
import type { Team } from '../team/domain';
import type { Trajectory } from '../trajectory/domain';

export interface GlobalSearchResponse{
    analyses: Analysis[];
    trajectories: Trajectory[];
    teams: Team[];
    plugins: Plugin[];
}
