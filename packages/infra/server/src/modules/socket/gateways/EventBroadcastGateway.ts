import { eventBus } from '@pollium/readable/events/EventBus';
import { BrowserChannel, BrowserGateway, browserRealtime } from '@shared/realtime/browser-channel';
import { teamRoom } from '@shared/realtime/team-subscription';
import logger from '@shared/logger';

const BROADCAST_EVENTS = [
    'trajectory.created',
    'trajectory.deleted',
    'trajectory.updated',
    'analysis.deleted',
    'analysis.status.changed',
    'analysis.stage.changed',
    'scene-artifact.upserted',
    'plugin.created',
    'plugin.deleted',
    'team.created',
    'team.deleted',
    'team-member.created',
    'team-member.deleted',
    'team-role.created',
    'team-role.deleted',
    'team-role.updated',
    'secret-key.created',
    'secret-key.deleted',
    'notebook.deleted',
    'whiteboard.deleted'
] as const;

let subscribed = false;

// Every instance hears every domain event, so each one sends it to its own members of the team's room
// and none relays it.
const subscribeOnce = (): void => {
    if (subscribed) return;
    subscribed = true;

    for (const name of BROADCAST_EVENTS) {
        eventBus.subscribe(name, (payload) => {
            const fields = payload as Record<string, unknown>;
            if (typeof fields.teamId !== 'string') {
                logger.warn(`@event-broadcast - ${name} has no teamId, not sent`);
                return;
            }

            browserRealtime.toLocalRoom(teamRoom(fields.teamId), name, {
                ...fields,
                timestamp: new Date().toISOString(),
                eventName: name
            });
        });
    }
};

// Hands a team's domain events to the tabs that selected it, under the event's own name.
@BrowserChannel()
export default class EventBroadcastGateway extends BrowserGateway{
    constructor(){
        super();
        subscribeOnce();
    }
}
