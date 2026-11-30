import TeamAIIntegration from '@modules/team/models/TeamAIIntegration';
import { buildLanguageModel } from '@modules/ai/services/ProviderRegistry';
import type { ResolvedModel } from '@modules/ai/contracts/provider';
import { decrypt } from '@shared/utilities/crypto';
import { AIErrors } from '@volt/contracts/modules/ai/errors';

class ModelResolver{
    async resolve(teamId: string, requestedProvider?: string, requestedModel?: string): Promise<ResolvedModel>{
        const integration = await this.#findIntegration(teamId, requestedProvider);
        const modelName = requestedModel || integration.defaultModel;

        if(!modelName){
            throw AIErrors.ProviderUnavailable();
        }

        const baseUrl = integration.metadata?.baseUrl;

        return {
            model: buildLanguageModel(integration.provider, modelName, {
                apiKey: integration.encryptedApiKey ? await decrypt(integration.encryptedApiKey) : '',
                baseURL: typeof baseUrl === 'string' ? baseUrl : undefined
            }),
            provider: integration.provider,
            modelName
        };
    }

    async #findIntegration(teamId: string, requestedProvider?: string): Promise<TeamAIIntegration>{
        const integrations = await TeamAIIntegration.find({
            where: {
                team: teamId,
                isEnabled: true
            },
            order: { createdAt: 'DESC' }
        });

        if(integrations.length === 0){
            throw AIErrors.IntegrationNotConfigured();
        }

        if(!requestedProvider) return integrations[0];

        const requested = integrations.find((integration) => integration.provider === requestedProvider);
        if(!requested){
            throw AIErrors.ProviderUnavailable(requestedProvider);
        }

        return requested;
    }
}

export default new ModelResolver();
