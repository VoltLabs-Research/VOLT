import queryClient from '@/shared/query/query-client';
import { teamAIIntegrationRoutes } from '@volt/contracts/modules/team/routes';
import { call } from '@pollium/readable-react/http/call';
import { invalidate } from '@pollium/readable-react/query/useMutation';
import { useQuery as useLegacyQuery } from '@tanstack/react-query';
import type { UseQueryOptions } from '@tanstack/react-query';
import type { GetTeamAIIntegrationModelsResponse, GetTeamAIIntegrationsResponse } from '@volt/contracts/modules/team/domain';

// The models are a sibling of the integrations' path, so a change to an integration names them.
export const AI_INTEGRATION_RESOURCES = [teamAIIntegrationRoutes.list, teamAIIntegrationRoutes.listModels];

// The ai module (client-b's lane) still reads these two with react-query's shape; they go once it
// reads teamAIIntegrationRoutes.list and listModels with useQuery.
const LEGACY_KEY = ['team-ai-integrations'];

export const useTeamAIIntegrationsQuery = (teamId: string, options?: Partial<UseQueryOptions<GetTeamAIIntegrationsResponse>>) => {
    return useLegacyQuery<GetTeamAIIntegrationsResponse>({
        queryKey: [...LEGACY_KEY, 'list', teamId],
        queryFn: () => call(teamAIIntegrationRoutes.list, { path: { teamId } }),
        ...options
    });
};

export const useTeamAIIntegrationModelsQuery = (teamId: string, options?: Partial<UseQueryOptions<GetTeamAIIntegrationModelsResponse>>) => {
    return useLegacyQuery<GetTeamAIIntegrationModelsResponse>({
        queryKey: [...LEGACY_KEY, 'models', teamId],
        queryFn: () => call(teamAIIntegrationRoutes.listModels, { path: { teamId } }),
        ...options
    });
};

/** Asks again for a team's integrations and their models, wherever they are read. */
export const refreshTeamAIIntegrations = async (): Promise<void> => {
    await Promise.all([
        invalidate(...AI_INTEGRATION_RESOURCES),
        queryClient.invalidateQueries({ queryKey: LEGACY_KEY })
    ]);
};
