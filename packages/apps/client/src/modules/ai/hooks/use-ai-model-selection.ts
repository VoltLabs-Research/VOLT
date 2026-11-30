import { useQuery } from '@pollium/readable-react/query/useQuery';
import { teamAIIntegrationRoutes } from '@volt/contracts/modules/team/routes';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AIModelChoice, AIProvider } from '@volt/contracts/modules/ai/domain';
import type { TeamAIModelListItem } from '@volt/contracts/modules/team/domain';

const createModelSelectionKey = (provider: AIProvider, modelId: string): string => (
    `${provider}::${modelId}`
);

const useAIModelSelection = (teamId: string | null) => {
    const [selectedModel, setSelectedModel] = useState<string | null>(null);

    // Under the given team, which may be a conversation's own rather than the one selected.
    const target = teamId ? { path: { teamId } } : null;
    const teamAIIntegrationsQuery = useQuery(teamAIIntegrationRoutes.list, target);
    const teamAIIntegrationModelsQuery = useQuery(teamAIIntegrationRoutes.listModels, target);

    // Until both answer, so the empty catalog is never read as no provider configured.
    const awaits = (query: { data: unknown; error: Error | undefined }) => query.data === null && query.error === undefined;
    const isProviderCatalogLoading = Boolean(teamId) && (awaits(teamAIIntegrationsQuery) || awaits(teamAIIntegrationModelsQuery));
    let providerCatalogError: string | null = null;
    if (teamAIIntegrationsQuery.error || teamAIIntegrationModelsQuery.error) {
        providerCatalogError = 'Failed to load provider catalog.';
    }

    const enabledProviders = useMemo(() => {
        return new Set(
            (teamAIIntegrationsQuery.data?.integrations ?? [])
                .filter((integration) => integration.isEnabled && integration.hasApiKey)
                .map((integration) => integration.provider)
        );
    }, [teamAIIntegrationsQuery.data]);

    const configuredProviderCatalog = useMemo(() => {
        return (teamAIIntegrationModelsQuery.data?.providers ?? []).filter((provider) => (
            enabledProviders.has(provider.provider) && provider.models.length > 0
        ));
    }, [enabledProviders, teamAIIntegrationModelsQuery.data]);

    const availableModelsForProvider = useMemo<TeamAIModelListItem[]>(() => {
        return configuredProviderCatalog
            .flatMap((provider) => (
                provider.models.map((model) => ({
                    ...model,
                    provider: provider.provider,
                    providerName: provider.providerName,
                    isDefault: provider.defaultModel === model.id
                }))
            ))
            .sort((left, right) => {
                if (left.isDefault !== right.isDefault) {
                    return left.isDefault ? -1 : 1;
                }

                if (left.providerName !== right.providerName) {
                    return left.providerName.localeCompare(right.providerName);
                }
                return left.name.localeCompare(right.name);
            });
    }, [configuredProviderCatalog]);

    const selectedModelDefinition = useMemo(() => {
        if (!selectedModel) return null;

        return availableModelsForProvider.find((model) => (
            createModelSelectionKey(model.provider, model.id) === selectedModel
        )) || null;
    }, [availableModelsForProvider, selectedModel]);

    const noProviderConfigured = Boolean(
        teamId
        && !isProviderCatalogLoading
        && configuredProviderCatalog.length === 0
    );

    const canSendMessage = Boolean(
        teamId
        && selectedModelDefinition
        && !noProviderConfigured
    );

    const choice = useMemo<AIModelChoice | null>(() => (selectedModelDefinition
        ? {
            provider: selectedModelDefinition.provider,
            model: selectedModelDefinition.id
        }
        : null), [selectedModelDefinition]);

    // Selects the model a conversation last answered with, when the team still offers it.
    const prefer = useCallback((preferred: AIModelChoice) => {
        const key = createModelSelectionKey(preferred.provider, preferred.model);
        if (availableModelsForProvider.some((model) => createModelSelectionKey(model.provider, model.id) === key)) {
            setSelectedModel(key);
        }
    }, [availableModelsForProvider]);

    useEffect(() => {
        if (!availableModelsForProvider.length) {
            setSelectedModel(null);
            return;
        }

        setSelectedModel((currentModel) => {
            if (currentModel && availableModelsForProvider.some((model) => (
                createModelSelectionKey(model.provider, model.id) === currentModel
            ))) {
                return currentModel;
            }

            const defaultModel = availableModelsForProvider.find((model) => model.isDefault) || availableModelsForProvider[0];
            if (!defaultModel) return null;

            return createModelSelectionKey(defaultModel.provider, defaultModel.id);
        });
    }, [availableModelsForProvider]);

    return {
        selectedModel,
        availableModelsForProvider,
        noProviderConfigured,
        canSendMessage,
        isProviderCatalogLoading,
        providerCatalogError,
        loadProviderCatalog: () => {
            teamAIIntegrationsQuery.reload();
            teamAIIntegrationModelsQuery.reload();
        },
        choice,
        prefer,
        setSelectedModel
    };
};

export default useAIModelSelection;
