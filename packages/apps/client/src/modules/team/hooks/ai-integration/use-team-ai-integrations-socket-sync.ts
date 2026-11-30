import { SOCKET_TEAM_AI_INTEGRATION_EVENTS } from '@/modules/socket/events/team';
import useSocket from '@/modules/socket/hooks/use-socket';
import { refreshTeamAIIntegrations } from './queries';
import { useEffect } from 'react';

const EVENTS = [
    SOCKET_TEAM_AI_INTEGRATION_EVENTS.CREATED,
    SOCKET_TEAM_AI_INTEGRATION_EVENTS.UPDATED,
    SOCKET_TEAM_AI_INTEGRATION_EVENTS.DELETED
];

/** Refreshes the team's integrations when another member changes one. */
export default function useTeamAIIntegrationsSocketSync(teamId: string | null | undefined): void {
    const socketService = useSocket();

    useEffect(() => {
        if (!teamId) return;

        // The rule this replaces named a teamId filter the invalidation hook never read.
        const refresh = (payload: unknown) => {
            if ((payload as { teamId?: string } | null)?.teamId !== teamId) return;
            void refreshTeamAIIntegrations();
        };

        const unsubscribers = EVENTS.map((event) => socketService.on(event, refresh));
        return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
    }, [socketService, teamId]);
}
