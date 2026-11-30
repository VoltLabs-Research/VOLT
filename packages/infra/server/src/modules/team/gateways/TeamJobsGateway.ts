import { BrowserChannel, BrowserGateway } from '@modules/socket/services/browser-channel';
import { teamSubscriptions } from '@modules/socket/services/team-subscription';
import teamJobsService from '@modules/team/services/team-jobs/TeamJobsService';
import logger from '@shared/logger';

// A tab that selects a team gets its jobs at once; changes follow on the team's room.
teamSubscriptions.on(async ({ connection, teamId }) => {
    try {
        connection.send('team.jobs.initial', await teamJobsService.getInitialTeamJobs(teamId));
    } catch (error) {
        logger.error(error, `@team-jobs - failed to read the jobs of team ${teamId}`);
    }
});

@BrowserChannel()
export default class TeamJobsGateway extends BrowserGateway{}
