import type { BrowserConnection } from '@modules/socket/services/browser-channel';

export interface TeamSubscription{
    connection: BrowserConnection;
    teamId: string;
    previousTeamId?: string;
}

type TeamSubscriptionHandler = (subscription: TeamSubscription) => void | Promise<void>;

// What other modules do when a tab selects a team: presence marks the user online, jobs send the
// team's jobs. Handlers are registered once per process, by the module that owns them.
class TeamSubscriptions{
    #handlers = new Set<TeamSubscriptionHandler>();

    on(handler: TeamSubscriptionHandler): void{
        this.#handlers.add(handler);
    }

    async notify(subscription: TeamSubscription): Promise<void>{
        for (const handler of this.#handlers) await handler(subscription);
    }
}

export const teamSubscriptions = new TeamSubscriptions();

export const teamRoom = (teamId: string): string => `team:${teamId}`;
