import { browserRealtime } from '@shared/realtime/browser-channel';
import { teamRoom } from '@shared/realtime/team-subscription';
import teamJobsService, { type TeamJobsInitialPayload } from './TeamJobsService';

class TeamJobsRealtimeSyncService {
    async broadcastSnapshot(teamId: string): Promise<TeamJobsInitialPayload> {
        const snapshot = await teamJobsService.getInitialTeamJobs(teamId);
        await browserRealtime.toRoom(teamRoom(teamId), 'team.jobs.initial', snapshot);
        return snapshot;
    }
}

export default new TeamJobsRealtimeSyncService();
