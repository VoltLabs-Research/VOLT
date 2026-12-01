import { teamAIIntegrationRoutes } from '@volt/contracts/modules/team/routes';
import { invalidate } from '@pollium/readable-react/query/useMutation';

// The models are a sibling of the integrations' path, so a change to an integration names them.
export const AI_INTEGRATION_RESOURCES = [teamAIIntegrationRoutes.list, teamAIIntegrationRoutes.listModels];

/** Asks again for a team's integrations and their models, wherever they are read. */
export const refreshTeamAIIntegrations = async (): Promise<void> => {
    await invalidate(...AI_INTEGRATION_RESOURCES);
};
