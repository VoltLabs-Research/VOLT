import { DefineEventGroup, Event } from '@pollium/readable/events/EventBus';
import teamJobProjectionService from '@modules/jobs/services/TeamJobProjectionService';
import type { TeamJobSnapshot } from '@shared/contracts/types/TeamJobSnapshot';
import { browserRealtime } from '@shared/realtime/browser-channel';
import { teamRoom } from '@shared/realtime/team-subscription';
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

    // A plugin's progress travels like any other change to the job: on its snapshot, as team.job.updated.
    // Every instance hears the event, but only the first to merge it gets a snapshot (to the others it
    // repeats what the snapshot shows), so that one sends it to every instance's tabs.
    @Event('progress.changed')
    async projectTeamJobProgress(payload: EventMap['job.progress.changed']) {
        let snapshot: TeamJobSnapshot | null;

        try {
            snapshot = await teamJobProjectionService.mergeProgress(payload);
        } catch (error) {
            logger.warn(error, `[jobs] Failed to persist job progress ${payload.jobId}`);
            return;
        }

        if (!snapshot) {
            return;
        }

        await browserRealtime.toRoom(teamRoom(snapshot.teamId), 'team.job.updated', {
            ...snapshot,
            timestamp: snapshot.timestamp ?? new Date().toISOString()
        });
    }
}
