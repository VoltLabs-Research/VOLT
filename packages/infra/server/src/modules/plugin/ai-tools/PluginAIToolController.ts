import typia from 'typia';
import AIToolController from '@shared/ai/AIToolController';
import { AITool, AIToolAccess } from '@shared/ai/tool';
import type { AIToolScope } from '@shared/contracts/types/AiToolScope';
import analysisResultSummarizer from '@modules/plugin/services/AnalysisResultSummarizer';
import pluginArgumentDescriber from '@modules/plugin/services/plugin/PluginArgumentDescriber';
import { PluginStatus } from '@volt/contracts/modules/plugin/enums';
import type { PluginRecord } from '@modules/plugin/contracts/plugin';
import type {
    ComparePluginsInput,
    ExecutePipelineInput,
    GetSubListingInput,
    InstallPluginInput,
    ListAnalysisResultOptionsInput,
    ListPluginListingDocumentsInput,
    ListPluginsInput,
    PluginRefInput,
    ReadAnalysisResultRowsInput,
    SearchRegistryPluginsInput,
    SummarizeAnalysisResultInput,
    UninstallPluginInput,
    ValidateWorkflowInput
} from '@volt/contracts/modules/plugin/ai-tools';
import { parsePagination } from '@pollium/readable/http/params';
import pluginCrudService, { PLUGIN_PAGE } from '@modules/plugin/services/plugin/PluginCrudService';
import pluginArchiveService from '@modules/plugin/services/plugin/PluginArchiveService';
import pipelineExecutionPlanner from '@modules/plugin/services/plugin/PipelineExecutionPlanner';
import registryGateway, { REGISTRY_SEARCH_PAGE } from '@modules/plugin/services/plugin/RegistryGateway';
import workflowValidatorService from '@modules/plugin/services/plugin/WorkflowValidatorService';
import pluginListingQueryService, { LISTING_PAGE } from '@modules/plugin/services/listing-row/PluginListingQueryService';
import analysisListingExportCatalogService from '@modules/plugin/services/listing-row/AnalysisListingExportCatalogService';
import type { IWorkflow } from '@volt/contracts/modules/plugin/workflow';

interface PluginTopology {
    name: string;
    status: string;
    argumentKeys: string[];
    exposureNames: string[];
    nodeCount: number;
    edgeCount: number;
    nodeTypeCounts: Record<string, number>;
}

const summarize = (plugin: PluginRecord): PluginTopology => {
    const { nodes, edges } = plugin.workflow;
    const nodeTypeCounts: Record<string, number> = {};
    for (const node of nodes) {
        nodeTypeCounts[node.type] = (nodeTypeCounts[node.type] ?? 0) + 1;
    }
    return {
        name: plugin.modifier?.name ?? plugin._id,
        status: plugin.status,
        argumentKeys: (plugin.arguments ?? []).map((arg) => arg.argument).filter(Boolean),
        exposureNames: (plugin.exposures ?? []).map((exposure) => exposure.name).filter(Boolean),
        nodeCount: nodes.length,
        edgeCount: edges.length,
        nodeTypeCounts
    };
};

const diffSets = (a: string[], b: string[]) => ({
    onlyInA: a.filter((item) => !b.includes(item)),
    onlyInB: b.filter((item) => !a.includes(item)),
    shared: a.filter((item) => b.includes(item))
});

export default class PluginAIToolController extends AIToolController {
    @AITool({
        name: 'install_plugin',
        description: 'Install a plugin from the registry into the team.',
        parameters: typia.llm.parameters<InstallPluginInput>(),
        validate: typia.createValidate<InstallPluginInput>(),
        access: AIToolAccess.Write,
        permission: 'plugin:create'
    })
    async installPlugin(input: InstallPluginInput & AIToolScope) {
        return pluginArchiveService.installFromRegistry(input);
    }

    @AITool({
        name: 'clone_plugin',
        description: 'Clone an existing plugin into a new draft.',
        parameters: typia.llm.parameters<PluginRefInput>(),
        validate: typia.createValidate<PluginRefInput>(),
        access: AIToolAccess.Write,
        permission: 'plugin:create',
        approval: false
    })
    async clonePlugin(input: PluginRefInput & AIToolScope) {
        return pluginCrudService.clonePlugin(input.pluginId, input.teamId);
    }

    @AITool({
        name: 'search_registry_plugins',
        description: 'Search the public registry for installable plugins.',
        parameters: typia.llm.parameters<SearchRegistryPluginsInput>(),
        validate: typia.createValidate<SearchRegistryPluginsInput>(),
        access: AIToolAccess.Read,
        permission: 'plugin:read'
    })
    async searchRegistryPlugins(input: SearchRegistryPluginsInput & AIToolScope) {
        const { total, items } = await registryGateway.search(input.q, parsePagination({
            page: input.page ?? 1,
            limit: input.limit ?? 20
        }, REGISTRY_SEARCH_PAGE));
        return {
            summary: `Found ${total} registry plugins.`,
            data: items
        };
    }

    @AITool({
        name: 'list_plugins',
        description: 'List analysis plugins installed in the team.',
        parameters: typia.llm.parameters<ListPluginsInput>(),
        validate: typia.createValidate<ListPluginsInput>(),
        access: AIToolAccess.Read,
        permission: 'plugin:read'
    })
    async listPlugins(input: ListPluginsInput & AIToolScope) {
        const { total, items: data } = await pluginCrudService.listPlugins({
            teamId: input.teamId,
            status: input.status
        }, parsePagination({
            page: input.page ?? 1,
            limit: input.limit ?? 50
        }, PLUGIN_PAGE));
        return {
            summary: `Found ${total} plugins.`,
            data
        };
    }

    @AITool({
        name: 'get_plugin',
        description: 'Get detailed metadata about a specific plugin.',
        parameters: typia.llm.parameters<PluginRefInput>(),
        validate: typia.createValidate<PluginRefInput>(),
        access: AIToolAccess.Read,
        permission: 'plugin:read'
    })
    async getPluginById(input: PluginRefInput & AIToolScope) {
        const plugin = await pluginCrudService.getPluginById(input.pluginId, input.teamId);
        return {
            summary: `Plugin "${plugin.modifier?.name ?? plugin._id}" (${plugin.status}).`,
            data: plugin
        };
    }

    @AITool({
        name: 'describe_plugin_arguments',
        description: 'Describe the configurable arguments a plugin accepts (key, type, default, range, options) so you can build a valid config before running it.',
        parameters: typia.llm.parameters<PluginRefInput>(),
        validate: typia.createValidate<PluginRefInput>(),
        access: AIToolAccess.Read,
        permission: 'plugin:read'
    })
    async describePluginArguments(input: PluginRefInput & AIToolScope) {
        const described = await pluginArgumentDescriber.describePluginArguments(input);
        return {
            summary: `Plugin "${described.name}" accepts ${described.arguments.length} argument(s).`,
            data: described
        };
    }

    @AITool({
        name: 'compare_plugins',
        description: 'Compare two plugins side by side: their arguments, exposures, and workflow topology (node/edge counts and node-type composition). Useful for explaining how two analysis plugins differ.',
        parameters: typia.llm.parameters<ComparePluginsInput>(),
        validate: typia.createValidate<ComparePluginsInput>(),
        access: AIToolAccess.Read,
        permission: 'plugin:read'
    })
    async comparePlugins(input: ComparePluginsInput & AIToolScope) {
        const [pluginA, pluginB] = await Promise.all([
            pluginCrudService.getPluginById(input.pluginIdA, input.teamId),
            pluginCrudService.getPluginById(input.pluginIdB, input.teamId)
        ]);

        const a = summarize(pluginA);
        const b = summarize(pluginB);

        const data = {
            a,
            b,
            argumentsDiff: diffSets(a.argumentKeys, b.argumentKeys),
            exposuresDiff: diffSets(a.exposureNames, b.exposureNames),
            topology: {
                nodeCountDelta: b.nodeCount - a.nodeCount,
                edgeCountDelta: b.edgeCount - a.edgeCount
            }
        };

        return {
            summary: `Compared "${a.name}" and "${b.name}": ${data.argumentsDiff.shared.length} shared arguments, ${data.exposuresDiff.shared.length} shared exposures; node counts ${a.nodeCount} vs ${b.nodeCount}.`,
            data
        };
    }

    @AITool({
        name: 'validate_workflow',
        description: 'Validate a plugin workflow graph (nodes + edges) in strict mode and report whether it is publishable, listing any structural errors. Pass pluginId to validate an existing plugin\'s draft graph.',
        parameters: typia.llm.parameters<ValidateWorkflowInput>(),
        validate: typia.createValidate<ValidateWorkflowInput>(),
        access: AIToolAccess.Read,
        permission: 'plugin:read'
    })
    async validateWorkflow(input: ValidateWorkflowInput) {
        const validation = await workflowValidatorService.validateWorkflow({
            ...input,
            workflow: input.workflow as unknown as IWorkflow
        });

        const summary = validation.validated
            ? 'Workflow is valid and publishable.'
            : `Workflow is invalid: ${(validation.errors ?? []).join('; ') || 'see errors.'}`;
        return {
            summary,
            data: validation
        };
    }

    @AITool({
        name: 'publish_plugin',
        description: 'Publish a plugin by transitioning it from Draft to Published. The existing workflow is strictly validated first; publishing fails if it is not valid.',
        parameters: typia.llm.parameters<PluginRefInput>(),
        validate: typia.createValidate<PluginRefInput>(),
        access: AIToolAccess.Write,
        permission: 'plugin:update'
    })
    async publishPlugin(input: PluginRefInput & AIToolScope) {
        const plugin = await pluginCrudService.updatePluginById({
            pluginId: input.pluginId,
            teamId: input.teamId,
            status: PluginStatus.PUBLISHED
        });

        return {
            summary: `Published plugin "${plugin.modifier?.name ?? plugin._id}".`,
            data: plugin
        };
    }

    @AITool({
        name: 'uninstall_plugin',
        description: 'Remove a plugin from the team.',
        parameters: typia.llm.parameters<UninstallPluginInput>(),
        validate: typia.createValidate<UninstallPluginInput>(),
        access: AIToolAccess.Write,
        permission: 'plugin:delete'
    })
    async uninstallPlugin(input: UninstallPluginInput & AIToolScope) {
        return pluginCrudService.deletePluginById(input.pluginId, input.teamId);
    }

    @AITool({
        name: 'execute_pipeline',
        description: 'Run an analysis pipeline on a trajectory: an ORDERED list of plugin stages executed sequentially on the team cluster. This is the ONLY way to run analysis — there is no single-plugin path. To run just one plugin, pass a one-stage pipeline. Stages run in array order against one evolving frame, so a stage that requiresExposures (see list_plugins) must come AFTER a stage whose producesExposures includes those ids (e.g. a reconstruction stage that emits a cluster table before a dislocation stage that consumes it). Call describe_plugin_arguments per plugin first to build each stage config. Returns a runId plus one entry per stage, in order: `analysisId` when the stage computed, `cachedFromAnalysisId` when an identical stage had already run. Track computed stages with get_analysis.',
        parameters: typia.llm.parameters<ExecutePipelineInput>(),
        validate: typia.createValidate<ExecutePipelineInput>(),
        access: AIToolAccess.Write,
        permission: 'plugin:create'
    })
    async executePipeline(input: ExecutePipelineInput & AIToolScope) {
        const { runId, stages } = await pipelineExecutionPlanner.executePipeline({
            ...input,
            stages: input.stages.map((stage) => ({
                kind: 'plugin',
                pluginId: stage.pluginId,
                config: stage.config ?? {}
            }))
        });

        const computedAnalysisIds = stages
            .map((stage) => stage.analysisId)
            .filter((analysisId): analysisId is string => analysisId !== undefined);
        const cachedCount = stages.filter((stage) => stage.cacheHit).length;

        const summary = computedAnalysisIds.length
            ? `Started a ${input.stages.length}-stage pipeline (run ${runId}). Computed analyses (in order): ${computedAnalysisIds.join(', ')}.${cachedCount ? ` ${cachedCount} stage${cachedCount === 1 ? ' was' : 's were'} served from cache.` : ''} Track each computed analysis with get_analysis.`
            : `Every stage of run ${runId} was served from cache; no new analysis was created.`;
        return {
            summary,
            data: {
                runId,
                stages
            }
        };
    }

    @AITool({
        name: 'list_plugin_listing_documents',
        description: 'List a plugin exposure\'s result rows as tabular metadata.',
        parameters: typia.llm.parameters<ListPluginListingDocumentsInput>(),
        validate: typia.createValidate<ListPluginListingDocumentsInput>(),
        access: AIToolAccess.Read,
        permission: 'plugin:read'
    })
    async listPluginListingDocuments(input: ListPluginListingDocumentsInput & AIToolScope) {
        const { total, items: data } = await pluginListingQueryService.getPluginListingDocuments(input, parsePagination({
            page: input.page ?? 1,
            limit: input.limit ?? 50
        }, LISTING_PAGE));
        return {
            summary: `Found ${total} listing rows.`,
            data
        };
    }

    @AITool({
        name: 'list_analysis_result_options',
        description: 'List the result exposures and sub-listings produced by an analysis, so you know what can be summarized or read before requesting it.',
        parameters: typia.llm.parameters<ListAnalysisResultOptionsInput>(),
        validate: typia.createValidate<ListAnalysisResultOptionsInput>(),
        access: AIToolAccess.Read,
        permission: 'plugin:read'
    })
    async listAnalysisResultOptions(input: ListAnalysisResultOptionsInput & AIToolScope) {
        const options = await analysisListingExportCatalogService.getExportOptions(input.analysisId, input.teamId);

        return {
            summary: `Analysis has ${options.listings.length} listing(s) and ${options.subListings.length} sub-listing(s).`,
            data: options
        };
    }

    @AITool({
        name: 'read_analysis_result_rows',
        description: 'Read individual rows of an analysis result table (paginated) when you need concrete values rather than aggregate statistics.',
        parameters: typia.llm.parameters<ReadAnalysisResultRowsInput>(),
        validate: typia.createValidate<ReadAnalysisResultRowsInput>(),
        access: AIToolAccess.Read,
        permission: 'plugin:read'
    })
    async readAnalysisResultRows(input: ReadAnalysisResultRowsInput & AIToolScope) {
        const pageNumber = input.page ?? 1;
        const rows = await pluginListingQueryService.getListingRowsByAnalysisId(input, parsePagination({
            page: pageNumber,
            limit: input.limit ?? 50
        }, LISTING_PAGE));
        const totalPages = Math.max(1, Math.ceil(rows.total / rows.page.limit));

        return {
            summary: `Returned ${rows.items.length} of ${rows.total} result rows (page ${pageNumber}/${totalPages}).`,
            data: {
                rows: rows.items,
                total: rows.total,
                page: pageNumber,
                totalPages
            }
        };
    }

    @AITool({
        name: 'get_sub_listing',
        description: 'Fetch the rows of a nested sub-listing within a plugin exposure for a specific trajectory timestep (paginated). Use when a result row drills down into a secondary table.',
        parameters: typia.llm.parameters<GetSubListingInput>(),
        validate: typia.createValidate<GetSubListingInput>(),
        access: AIToolAccess.Read,
        permission: 'plugin:read'
    })
    async getSubListing(input: GetSubListingInput & AIToolScope) {
        const pageNumber = input.page ?? 1;
        const subListing = await pluginListingQueryService.getSubListing(input, parsePagination({
            page: pageNumber,
            limit: input.limit ?? 50
        }, LISTING_PAGE));
        const totalPages = Math.max(1, Math.ceil(subListing.total / subListing.page.limit));

        return {
            summary: `Sub-listing "${input.subListingName}" returned ${subListing.items.length} of ${subListing.total} rows (page ${pageNumber}/${totalPages}).`,
            data: {
                ...subListing.extra,
                rows: subListing.items,
                total: subListing.total,
                page: pageNumber,
                totalPages
            }
        };
    }

    @AITool({
        name: 'summarize_analysis_result',
        description: 'Summarize an analysis result into per-column statistics (numeric: count/min/max/mean/stddev; categorical: distinct count and top values) so you can reason about the scientific output.',
        parameters: typia.llm.parameters<SummarizeAnalysisResultInput>(),
        validate: typia.createValidate<SummarizeAnalysisResultInput>(),
        access: AIToolAccess.Read,
        permission: 'plugin:read'
    })
    async summarizeAnalysisResult(input: SummarizeAnalysisResultInput & AIToolScope) {
        const summarized = await analysisResultSummarizer.summarizeAnalysisResult(input);

        if (!summarized.hasResults) {
            return {
                summary: summarized.note ?? 'No results available.',
                data: summarized
            };
        }

        const columnCount = summarized.exposures.reduce((sum, exposure) => sum + exposure.columns.length, 0);
        const summary = `Analysis "${summarized.pluginDisplayName}"${summarized.trajectoryName ? ` on trajectory "${summarized.trajectoryName}"` : ''}: `
            + `${summarized.rowCount.toLocaleString('en-US')} rows across ${summarized.exposures.length} exposure(s), ${columnCount} columns summarized.`;

        return {
            summary,
            data: summarized
        };
    }

}
