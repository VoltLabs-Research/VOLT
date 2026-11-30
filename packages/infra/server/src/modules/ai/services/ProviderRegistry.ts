import { createAnthropic } from '@ai-sdk/anthropic';
import { createCerebras } from '@ai-sdk/cerebras';
import { createCohere } from '@ai-sdk/cohere';
import { createDeepInfra } from '@ai-sdk/deepinfra';
import { createDeepSeek } from '@ai-sdk/deepseek';
import { createFireworks } from '@ai-sdk/fireworks';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createGroq } from '@ai-sdk/groq';
import { createMistral } from '@ai-sdk/mistral';
import { createOpenAI } from '@ai-sdk/openai';
import { createTogetherAI } from '@ai-sdk/togetherai';
import { createXai } from '@ai-sdk/xai';
import { createOllama } from 'ollama-ai-provider-v2';
import type { LanguageModel } from 'ai';
import { AIProvider } from '@volt/contracts/modules/ai/domain';
import { AIErrors } from '@volt/contracts/modules/ai/errors';

interface SdkOptions{
    apiKey?: string;
    baseURL?: string;
}

type SdkFactory = (options: SdkOptions) => (modelId: string) => LanguageModel;

const SDK_FACTORIES: Record<AIProvider, SdkFactory> = {
    [AIProvider.OpenAI]: createOpenAI,
    [AIProvider.Anthropic]: createAnthropic,
    [AIProvider.Google]: createGoogleGenerativeAI,
    [AIProvider.Groq]: createGroq,
    [AIProvider.XAI]: createXai,
    [AIProvider.Mistral]: createMistral,
    [AIProvider.Cohere]: createCohere,
    [AIProvider.DeepSeek]: createDeepSeek,
    [AIProvider.DeepInfra]: createDeepInfra,
    [AIProvider.Cerebras]: createCerebras,
    [AIProvider.TogetherAI]: createTogetherAI,
    [AIProvider.Fireworks]: createFireworks,
    [AIProvider.Ollama]: createOllama
};

export const buildLanguageModel = (provider: AIProvider, modelName: string, options: SdkOptions): LanguageModel => {
    const factory = SDK_FACTORIES[provider];
    if(!factory){
        throw AIErrors.ProviderUnavailable(provider);
    }

    return factory(options)(modelName);
};
