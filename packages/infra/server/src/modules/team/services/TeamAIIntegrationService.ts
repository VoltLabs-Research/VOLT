import TeamAIIntegrationEntity from '@modules/team/models/TeamAIIntegration';
import { dedupeEnabledModels, offeredModels, type TeamAIProvider } from '@modules/team/contracts/team-ai-integration';
import {
    getAllProviderMetadata,
    getProviderMetadata,
    normalizeProvider
} from '@modules/team/services/ai-integration/TeamAIProviderCatalog';
import { encrypt } from '@shared/utilities/crypto';
import type { TeamAIIntegrationMutationInput } from '@volt/contracts/modules/team/http';
import type {
    GetTeamAIIntegrationsResponse,
    GetTeamAIIntegrationModelsResponse,
    TeamAIIntegration,
    TeamAIIntegrationMutationResponse,
    TeamAIProviderModels,
    TeamAIModelListItem
} from '@volt/contracts/modules/team/domain';
import { TeamAIIntegrationErrors } from '@volt/contracts/modules/team/errors';

interface TeamAIIntegrationLookup{
    provider: TeamAIProvider;
    existing: TeamAIIntegrationEntity | null;
}

class TeamAIIntegrationService{
    async listByTeamId(teamId: string): Promise<GetTeamAIIntegrationsResponse>{
        const integrations = await TeamAIIntegrationEntity.find({
            where: { team: teamId },
            order: { createdAt: 'DESC' }
        });

        return {
            teamId,
            integrations: integrations.map((integration) => this.#toItem(integration)),
            providers: getAllProviderMetadata()
        };
    }

    async listModels(teamId: string): Promise<GetTeamAIIntegrationModelsResponse>{
        const integrations = await TeamAIIntegrationEntity.find({
            where: {
                team: teamId,
                isEnabled: true
            },
            order: { createdAt: 'DESC' }
        });

        const providers: TeamAIProviderModels[] = [];
        const models: TeamAIModelListItem[] = [];

        for(const integration of integrations){
            const providerMeta = getProviderMetadata(integration.provider);
            const providerModels = offeredModels(integration.defaultModel, integration.enabledModels).map((model) => ({
                id: model.id,
                name: model.name
            }));

            providers.push({
                provider: integration.provider,
                providerName: providerMeta.name,
                defaultModel: integration.defaultModel ?? undefined,
                metadata: integration.metadata,
                models: providerModels
            });

            providerModels.forEach((model) => {
                models.push({
                    ...model,
                    provider: integration.provider,
                    providerName: providerMeta.name,
                    isDefault: integration.defaultModel === model.id
                });
            });
        }

        return {
            teamId,
            providers,
            models
        };
    }

    async createByProvider(teamId: string, userId: string, providerRaw: string, input: TeamAIIntegrationMutationInput): Promise<TeamAIIntegrationMutationResponse>{
        const { provider, existing } = await this.#findByProvider(teamId, providerRaw);
        if(existing){
            throw TeamAIIntegrationErrors.AlreadyExists();
        }

        const requiresApiKey = provider !== 'ollama';
        const providedApiKey = input.apiKey?.trim();
        if(requiresApiKey && !providedApiKey){
            throw TeamAIIntegrationErrors.ApiKeyRequired();
        }

        const defaultModel = input.defaultModel?.trim() || null;
        if(!defaultModel){
            throw TeamAIIntegrationErrors.ModelUnsupported();
        }

        const persisted = await TeamAIIntegrationEntity.create({
            team: teamId,
            provider,
            encryptedApiKey: await encrypt(providedApiKey || 'ollama-local'),
            isEnabled: input.isEnabled ?? true,
            defaultModel,
            enabledModels: dedupeEnabledModels(input.enabledModels),
            metadata: input.metadata ?? {},
            createdBy: userId
        }).save();

        return { integration: this.#toItem(persisted) };
    }

    async updateByProvider(teamId: string, providerRaw: string, input: TeamAIIntegrationMutationInput): Promise<TeamAIIntegrationMutationResponse>{
        const { existing } = await this.#findByProvider(teamId, providerRaw);
        if(!existing){
            throw TeamAIIntegrationErrors.NotFound();
        }

        const apiKey = input.apiKey?.trim();
        const encryptedApiKey = apiKey
            ? await encrypt(apiKey)
            : existing.encryptedApiKey || await encrypt('ollama-local');

        const defaultModel = input.defaultModel?.trim() || existing.defaultModel || null;
        if(!defaultModel){
            throw TeamAIIntegrationErrors.ModelUnsupported();
        }

        const persisted = await Object.assign(existing, {
            encryptedApiKey,
            isEnabled: input.isEnabled ?? existing.isEnabled,
            defaultModel,
            enabledModels: input.enabledModels
                ? dedupeEnabledModels(input.enabledModels)
                : existing.enabledModels || [],
            metadata: input.metadata ?? existing.metadata
        }).save();

        return { integration: this.#toItem(persisted) };
    }

    async deleteByProvider(teamId: string, providerRaw: string): Promise<void>{
        const { provider, existing } = await this.#findByProvider(teamId, providerRaw);
        if(!existing){
            throw TeamAIIntegrationErrors.NotFound();
        }

        await TeamAIIntegrationEntity.delete({
            team: teamId,
            provider
        });
    }

    async #findByProvider(teamId: string, providerRaw: string): Promise<TeamAIIntegrationLookup>{
        const provider = normalizeProvider(providerRaw);
        if(!provider){
            throw TeamAIIntegrationErrors.ProviderUnsupported();
        }

        const existing = await TeamAIIntegrationEntity.findOneBy({
            team: teamId,
            provider
        });

        return {
            provider,
            existing
        };
    }

    #toItem(integration: TeamAIIntegrationEntity): TeamAIIntegration{
        const providerMetadata = getProviderMetadata(integration.provider);
        return {
            _id: integration.id,
            teamId: integration.team,
            provider: integration.provider,
            providerName: providerMetadata.name,
            isEnabled: integration.isEnabled,
            defaultModel: integration.defaultModel ?? undefined,
            enabledModels: offeredModels(integration.defaultModel, integration.enabledModels),
            metadata: integration.metadata,
            hasApiKey: true,
            createdBy: integration.createdBy,
            createdAt: integration.createdAt.toISOString(),
            updatedAt: integration.updatedAt.toISOString()
        };
    }
}

export default new TeamAIIntegrationService();
