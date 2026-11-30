import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import teamJobProjectionService from '@modules/jobs/services/TeamJobProjectionService';
import type { TeamJobSnapshot } from '@shared/contracts/types/TeamJobSnapshot';
import { browserRealtime } from '@modules/socket/services/browser-channel';
import { teamRoom } from '@modules/socket/services/team-subscription';
import logger from '@shared/logger';

@DefineEventGroup('job')
export default class JobEvents {
    @Event('status.changed')
    async projectTeamJobSnapshot(payload: EventMap['job.status.changed']) {
        const { jobId } = payload;
        let snapshot: TeamJobSnapshot | null;

        try {
            snapshot = await teamJobProjectionService.upsertFromStatusChangedEvent(payload);
        } catch (error) {
            logger.warn(error, `[jobs] Failed to persist projected job snapshot ${jobId}`);
            return;
        }

        if (!snapshot) {
            return;
        }

        // Every instance hears the event and projects it, so each one tells only its own tabs.
        browserRealtime.toLocalRoom(teamRoom(snapshot.teamId), 'team.job.updated', {
            ...snapshot,
            timestamp: snapshot.timestamp ?? new Date().toISOString()
        });
    }
}
