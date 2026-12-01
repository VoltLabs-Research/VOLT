import type { AIProvider } from '@volt/contracts/modules/ai/domain';
import type { EnabledModel } from '@volt/contracts/modules/team/domain';

export type TeamAIProvider = AIProvider;

export const dedupeEnabledModels = (models: EnabledModel[] = []): EnabledModel[] => {
    const byId = new Map<string, EnabledModel>();

    for(const { id, name } of models){
        const model = {
            id: id.trim(),
            name: name.trim()
        };
        if(model.id.length > 0 && model.name.length > 0) byId.set(model.id, model);
    }

    return [...byId.values()];
};

// The default model is one the integration offers even when its enabled list leaves it out (an
// integration made over the API with only a default): the AI page would otherwise find no model
// and say no provider is configured. Listed first, under its id, unless the list names it.
export const offeredModels = (defaultModel: string | null, enabledModels: EnabledModel[] = []): EnabledModel[] => (
    defaultModel && !enabledModels.some((model) => model.id === defaultModel)
        ? [{
            id: defaultModel,
            name: defaultModel
        }, ...enabledModels]
        : enabledModels
);
