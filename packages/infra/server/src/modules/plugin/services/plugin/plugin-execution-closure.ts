import type { Plugin } from '@modules/plugin/contracts/plugin';
import pluginDependencyResolverService from '@modules/plugin/services/plugin/PluginDependencyResolverService';
import type { PluginReferenceExecutionRequest } from '@volt/contracts/modules/analysis/daemon';
import { PluginErrors } from '@volt/contracts/modules/plugin/errors';

interface PluginExecutionClosure {
    plugins: Plugin[];
    executions: PluginReferenceExecutionRequest[];
}

const rejectOnErrors = (errors: string[]): void => {
    if (errors.length) {
        throw PluginErrors.NotValidCannotExecute();
    }
};

export const resolveExecutionClosure = async (
    plugin: Plugin,
    config: Record<string, unknown>
): Promise<PluginExecutionClosure> => {
    const references = await pluginDependencyResolverService.validateArgumentPluginReferenceExecutions(plugin, config);
    rejectOnErrors(references.errors);

    const ownDependencies = await pluginDependencyResolverService.collectTransitivePublishedDependencies(plugin);
    rejectOnErrors(ownDependencies.errors);

    const referencedDependencies = await pluginDependencyResolverService.collectTransitivePublishedDependenciesForPlugins(
        references.plugins
    );
    rejectOnErrors(referencedDependencies.errors);

    const plugins = Array.from(new Map(
        [
            ...ownDependencies.dependencies,
            ...references.plugins,
            ...referencedDependencies.dependencies
        ].map((candidate) => [candidate.id, candidate])
    ).values());

    return {
        plugins,
        executions: references.executions
    };
};
