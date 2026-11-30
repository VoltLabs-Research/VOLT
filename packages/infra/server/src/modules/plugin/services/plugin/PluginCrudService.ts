import { ErrorCodes } from '@core/constants/error-codes';
import PluginEntity from '@modules/plugin/models/Plugin';
import Workflow from '@modules/plugin/models/plugin/workflow/Workflow';
import type { Plugin, PluginRecord } from '@modules/plugin/contracts/plugin';
import {
    mapPluginToRecord,
    projectWorkflowColumns,
    requirePlugin,
    requirePluginEntity,
    toPluginLike
} from '@modules/plugin/services/plugin/PluginQueries';
import workflowValidatorService, { WorkflowValidationMode } from '@modules/plugin/services/plugin/WorkflowValidatorService';
import ApplicationError from '@shared/errors/ApplicationError';
import eventBus from '@shared/events/PostgresEventBus';
import logger from '@shared/logger';
import { paginate, type Page } from '@shared/persistence/paginate';
import type { Paginated } from '@pollium/readable/http/responses';
import { PluginStatus, NodeType } from '@volt/contracts/modules/plugin/enums';
import type { FindOptionsWhere } from 'typeorm';
import type { IEntrypointData, IWorkflow } from '@volt/contracts/modules/plugin/workflow';

export interface ListPluginsInput {
    teamId: string;
    status?: PluginStatus;
}

export interface UpdatePluginByIdInput {
    pluginId: string;
    teamId: string;
    workflow?: IWorkflow;
    status?: PluginStatus;
}

export const PLUGIN_PAGE = {
    defaultLimit: 100,
    maxLimit: 500
};

// Where a plugin's binary lives is written only by committing its upload; a workflow sent by a client
// never carries it, so it cannot point a plugin at another plugin's binary.
const BINARY_FIELDS = ['binary', 'binaryObjectPath', 'binaryFileName', 'binaryHash'] as const;

class PluginCrudService {
    async listPlugins(input: ListPluginsInput, page: Page): Promise<Paginated<PluginRecord>> {
        const where: FindOptionsWhere<PluginEntity> = {
            team: input.teamId,
            ...(input.status ? { status: input.status } : {})
        };
        const [plugins, total] = await PluginEntity.findAndCount({
            where,
            skip: page.offset,
            take: page.limit
        });

        return paginate([plugins.map((plugin) => mapPluginToRecord(toPluginLike(plugin))), total], page);
    }

    async createPlugin(workflowProps: IWorkflow, teamId: string): Promise<{ plugin: PluginRecord }> {
        const validation = await workflowValidatorService.validate(workflowProps, undefined, WorkflowValidationMode.Draft);
        if (!validation.isValid) {
            throw ApplicationError.badRequest(
                ErrorCodes.PLUGIN_NOT_VALID_CANNOT_PUBLISH,
                `Plugin workflow is invalid: ${(validation.errors ?? []).join(', ')}`
            );
        }

        return { plugin: await this.#createDraft(this.#withoutBinaryFields(workflowProps), teamId) };
    }

    async clonePlugin(pluginId: string, teamId: string): Promise<{ plugin: PluginRecord }> {
        const original = await requirePlugin(pluginId, teamId);

        const nodes = original.props.workflow.props.nodes.map((node) => {
            if (node.type !== NodeType.MODIFIER || !node.data.modifier) return node;
            return {
                ...node,
                data: {
                    ...node.data,
                    modifier: {
                        ...node.data.modifier,
                        name: `${node.data.modifier.name} (Copy)`
                    }
                }
            };
        });

        return {
            plugin: await this.#createDraft({
                ...original.props.workflow.props,
                nodes
            }, teamId)
        };
    }

    async getPluginById(pluginId: string, teamId?: string): Promise<PluginRecord> {
        return mapPluginToRecord(await requirePlugin(pluginId, teamId));
    }

    async updatePluginById(input: UpdatePluginByIdInput): Promise<PluginRecord> {
        const plugin = await requirePlugin(input.pluginId, input.teamId);
        const effectiveStatus = input.status ?? plugin.props.status;
        const update: Partial<PluginEntity> = {};

        if (input.status) update.status = input.status;

        if (input.workflow) {
            const workflow = this.#withoutBinaryFields(input.workflow);
            this.#carryOverBinaryFields(plugin.props.workflow.entrypoint, workflow);
            await this.#assertPublishable(workflow, plugin.id, effectiveStatus);

            Object.assign(update, projectWorkflowColumns(new Workflow(plugin._id, workflow), plugin._id));
        } else if (input.status === PluginStatus.PUBLISHED) {
            await this.#assertPublishable(plugin.props.workflow.props, plugin.id, PluginStatus.PUBLISHED);
        }

        const updatedPlugin = toPluginLike(
            await Object.assign(await requirePluginEntity(input.pluginId, input.teamId), update).save()
        );

        if (input.status === PluginStatus.PUBLISHED && plugin.props.status !== PluginStatus.PUBLISHED) {
            await this.#emitPublished(updatedPlugin);
        }

        return mapPluginToRecord(updatedPlugin);
    }

    async deletePluginById(pluginId: string, teamId: string): Promise<null> {
        const pluginEntity = await requirePluginEntity(pluginId, teamId);
        const plugin = toPluginLike(pluginEntity);

        await pluginEntity.remove();

        await eventBus.emit('plugin.deleted', {
            pluginId: plugin.id,
            teamId: plugin.props.team,
            workflow: plugin.props.workflow
        });

        return null;
    }

    async #createDraft(workflowProps: IWorkflow, teamId: string): Promise<PluginRecord> {
        const pluginEntity = await PluginEntity.create({
            ...projectWorkflowColumns(new Workflow('', workflowProps), ''),
            team: teamId,
            status: PluginStatus.DRAFT
        }).save();
        const plugin = toPluginLike(pluginEntity);

        await eventBus.emit('plugin.created', {
            pluginId: plugin._id,
            teamId
        });

        return mapPluginToRecord(plugin);
    }

    async #assertPublishable(workflow: IWorkflow, pluginId: string, status: PluginStatus): Promise<void> {
        const mode = status === PluginStatus.PUBLISHED
            ? WorkflowValidationMode.Strict
            : WorkflowValidationMode.Draft;
        const { isValid, errors } = await workflowValidatorService.validate(workflow, pluginId, mode);

        if (status === PluginStatus.PUBLISHED && !isValid) {
            throw ApplicationError.badRequest(
                ErrorCodes.PLUGIN_NOT_VALID_CANNOT_PUBLISH,
                `Plugin not valid, cannot publish: ${(errors ?? []).join(', ')}`
            );
        }
    }

    #withoutBinaryFields(incoming: IWorkflow): IWorkflow {
        return {
            ...incoming,
            nodes: incoming.nodes.map((node) => {
                if (node.type !== NodeType.ENTRYPOINT || !node.data.entrypoint) return node;

                const entrypoint = { ...node.data.entrypoint };
                for (const field of BINARY_FIELDS) delete entrypoint[field];
                return {
                    ...node,
                    data: {
                        ...node.data,
                        entrypoint
                    }
                };
            })
        };
    }

    #carryOverBinaryFields(current: IEntrypointData | undefined, incoming: IWorkflow): void {
        const incomingNode = incoming.nodes.find((node) => node.type === NodeType.ENTRYPOINT);

        if (!current || !incomingNode?.data.entrypoint) {
            return;
        }

        const { binary, binaryObjectPath, binaryFileName, binaryHash } = current;
        incomingNode.data.entrypoint = {
            ...incomingNode.data.entrypoint,
            binary,
            binaryObjectPath,
            binaryFileName,
            binaryHash
        };
    }

    async #emitPublished(plugin: Plugin): Promise<void> {
        const entrypoint = plugin.props.workflow.entrypoint;

        await eventBus.emit('plugin.published', {
            pluginId: plugin.id,
            teamId: plugin.props.team,
            binaryObjectPath: entrypoint?.binaryObjectPath,
            requirementsFile: entrypoint?.requirementsFile,
            entrypointScript: entrypoint?.entrypointScript,
            binaryHash: entrypoint?.binaryHash
        }).catch((error: unknown) => {
            logger.warn({
                err: error,
                pluginId: plugin.id
            }, '@plugin-crud-service: failed to publish plugin.published');
        });
    }
}

export default new PluginCrudService();
