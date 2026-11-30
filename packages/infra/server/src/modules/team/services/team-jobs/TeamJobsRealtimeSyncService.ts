import { browserRealtime } from '@modules/socket/services/browser-channel';
import { teamRoom } from '@modules/socket/services/team-subscription';
import teamJobsService, { type TeamJobsInitialPayload } from './TeamJobsService';

class TeamJobsRealtimeSyncService {
    async broadcastSnapshot(teamId: string): Promise<TeamJobsInitialPayload> {
        const snapshot = await teamJobsService.getInitialTeamJobs(teamId);
        await browserRealtime.toRoom(teamRoom(teamId), 'team.jobs.initial', snapshot);
        return snapshot;
    }
}

export default new TeamJobsRealtimeSyncService();
