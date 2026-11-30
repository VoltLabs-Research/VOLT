import { eventBus } from '@pollium/readable/events/EventBus';
import ScriptingNotebook from '@modules/scripting/models/ScriptingNotebook';
import notebookCredentialService from '@modules/scripting/services/NotebookCredentialService';
import { JupyterNotebookService } from '@modules/scripting/services/JupyterNotebookService';
import notebookRuntimeTerminator from '@modules/scripting/services/NotebookRuntimeTerminator';
import { buildScriptingNotebookPath, DEFAULT_SCRIPTING_NOTEBOOK_TITLE } from '@modules/scripting/services/scripting-notebook-defaults';
import { toScriptingNotebookView } from '@modules/scripting/services/scripting-notebook-view';
import type { NotebookIdentityInput, ScriptingNotebookView } from '@modules/scripting/contracts/scripting-notebook';
import { ScriptingNotebookScope } from '@volt/contracts/modules/scripting/domain';
import type {
    NotebookDocument,
    SaveNotebookContentResponse,
    ScriptingNotebookContainerResources
} from '@volt/contracts/modules/scripting/domain';
import teamClusterSelectionService from '@modules/cluster/services/team-cluster/TeamClusterSelectionService';
import { paginate, type Page } from '@shared/persistence/paginate';
import type { Paginated } from '@pollium/readable/http/responses';
import { IsNull, Not } from 'typeorm';
import type { FindOptionsWhere } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { RequestError, ValidationError } from '@pollium/readable/app/errors';
import { ScriptingErrors } from '@volt/contracts/modules/scripting/errors';

export const SCRIPTING_NOTEBOOK_PAGE = {
    defaultLimit: 500,
    maxLimit: 500
};

const MIN_CONTAINER_CPUS = 0.5;
const MIN_CONTAINER_MEMORY_MB = 128;

const TEAM_CLUSTER_SELECTION = {
    id: true,
    name: true
} as const;

const TRAJECTORY_SELECTION = {
    id: true,
    name: true
} as const;

const CREATED_BY_SELECTION = {
    id: true,
    firstName: true,
    lastName: true,
    email: true,
    avatar: true
} as const;

interface CreateNotebookInput{
    teamId: string;
    userId: string;
    title?: string;
    teamClusterId?: string;
}

interface SaveNotebookContentInput extends NotebookIdentityInput{
    content: unknown;
}

interface UpdateNotebookInput{
    teamId: string;
    notebookId: string;
    title?: string;
    teamClusterId?: string;
    containerResources?: ScriptingNotebookContainerResources;
}

interface ListNotebooksInput{
    teamId: string;
    trajectoryId?: string;
    scope?: ScriptingNotebookScope;
}

interface UpdateNotebookPatch{
    title?: string;
    teamCluster?: string;
    containerResources?: ScriptingNotebookContainerResources;
}

const isRecord = (value: unknown): value is Record<string, unknown> => (
    typeof value === 'object' && value !== null && !Array.isArray(value)
);

// A document of nbformat's: cells, each with its type and source. What else they hold is kept as
// the client wrote it.
const requireNotebookDocument = (content: unknown): NotebookDocument => {
    const isDocument = isRecord(content)
        && Array.isArray(content.cells)
        && content.cells.every((cell) => isRecord(cell) && typeof cell.cell_type === 'string' && (typeof cell.source === 'string' || Array.isArray(cell.source)));
    if(!isDocument){
        throw new ValidationError({ body: 'Expected a notebook document' });
    }
    return content as unknown as NotebookDocument;
};

const requireContainerResources = (resources: ScriptingNotebookContainerResources) => {
    if(!(resources.cpus >= MIN_CONTAINER_CPUS)){
        throw new ValidationError({ containerResources: `At least ${MIN_CONTAINER_CPUS} cpus` });
    }
    if(!(resources.memoryMB >= MIN_CONTAINER_MEMORY_MB)){
        throw new ValidationError({ containerResources: `At least ${MIN_CONTAINER_MEMORY_MB} MB of memory` });
    }
};

class ScriptingService{
    #notebookTemplate = new JupyterNotebookService();
    async listNotebooks(input: ListNotebooksInput, page: Page): Promise<Paginated<ScriptingNotebookView>>{
        const where: FindOptionsWhere<ScriptingNotebook> = { team: input.teamId };

        if(input.trajectoryId){
            where.trajectory = input.trajectoryId;
        }else if(input.scope === ScriptingNotebookScope.General){
            where.trajectory = IsNull();
        }else if(input.scope === ScriptingNotebookScope.Trajectory){
            where.trajectory = Not(IsNull());
        }

        const [notebooks, total] = await ScriptingNotebook.findAndCount({
            where,
            relations: {
                teamClusterRef: true,
                trajectoryRef: true,
                createdByRef: true
            },
            select: {
                teamClusterRef: TEAM_CLUSTER_SELECTION,
                trajectoryRef: TRAJECTORY_SELECTION,
                createdByRef: CREATED_BY_SELECTION
            },
            order: { updatedAt: 'DESC' },
            skip: page.offset,
            take: page.limit
        });

        return paginate([notebooks.map(toScriptingNotebookView), total], page);
    }

    async createNotebook(input: CreateNotebookInput): Promise<ScriptingNotebookView>{
        const notebookContent = await this.#notebookTemplate.resolveNotebookTemplateContent();
        const teamClusterId = await teamClusterSelectionService.resolveConnectedClusterId(input.teamId, input.teamClusterId);
        const notebook = await ScriptingNotebook.create({
            team: input.teamId,
            teamCluster: teamClusterId,
            title: input.title?.trim() || DEFAULT_SCRIPTING_NOTEBOOK_TITLE,
            notebookPath: buildScriptingNotebookPath(randomUUID()),
            trajectory: null,
            createdBy: input.userId,
            content: notebookContent
        }).save();

        return toScriptingNotebookView(notebook);
    }

    async getNotebook(input: NotebookIdentityInput): Promise<ScriptingNotebookView & { content: ScriptingNotebook['content'] }>{
        const notebook = await ScriptingNotebook.findOne({
            where: {
                id: input.notebookId,
                team: input.teamId
            },
            relations: {
                teamClusterRef: true,
                trajectoryRef: true,
                createdByRef: true
            },
            select: {
                teamClusterRef: TEAM_CLUSTER_SELECTION,
                trajectoryRef: TRAJECTORY_SELECTION,
                createdByRef: CREATED_BY_SELECTION
            }
        });
        if(!notebook){
            throw ScriptingErrors.NotebookNotFound();
        }

        return {
            ...toScriptingNotebookView(notebook),
            content: notebook.content
        };
    }

    async saveNotebookContent(input: SaveNotebookContentInput): Promise<SaveNotebookContentResponse>{
        const notebook = await ScriptingNotebook.findOneBy({
            id: input.notebookId,
            team: input.teamId
        });
        if(!notebook){
            throw ScriptingErrors.NotebookNotFound();
        }

        notebook.content = requireNotebookDocument(input.content) as unknown as ScriptingNotebook['content'];
        const saved = await notebook.save();

        return { updatedAt: saved.updatedAt.toISOString() };
    }

    async updateNotebook(input: UpdateNotebookInput): Promise<ScriptingNotebookView>{
        const existing = await ScriptingNotebook.findOneBy({
            id: input.notebookId,
            team: input.teamId
        });
        if(!existing){
            throw ScriptingErrors.NotebookNotFound();
        }

        const patch: UpdateNotebookPatch = {};
        let resetRuntime = false;

        if(input.title !== undefined){
            const title = input.title.trim();
            if(!title){
                throw new ValidationError({ title: 'Required' });
            }
            patch.title = title;
        }

        if(input.teamClusterId){
            const resolvedTeamClusterId = await teamClusterSelectionService.resolveConnectedClusterId(input.teamId, input.teamClusterId);
            if(existing.teamCluster !== resolvedTeamClusterId){
                patch.teamCluster = resolvedTeamClusterId;
                resetRuntime = true;
            }
        }

        if(input.containerResources){
            const next = input.containerResources;
            requireContainerResources(next);
            if(existing.containerResources?.cpus !== next.cpus || existing.containerResources?.memoryMB !== next.memoryMB){
                patch.containerResources = next;
                resetRuntime = true;
            }
        }

        if(patch.title === undefined && patch.teamCluster === undefined && patch.containerResources === undefined){
            throw RequestError.ValidationFailed();
        }

        if(resetRuntime && existing.teamCluster && existing.runtimeNotebookId){
            await notebookRuntimeTerminator.terminate(existing.teamCluster, existing.runtimeNotebookId);
        }

        const updated = await Object.assign(existing, patch).save();

        return toScriptingNotebookView(updated);
    }

    async deleteNotebook(input: NotebookIdentityInput): Promise<null>{
        const notebook = await ScriptingNotebook.findOneBy({
            id: input.notebookId,
            team: input.teamId
        });
        if(!notebook){
            throw ScriptingErrors.NotebookNotFound();
        }

        if(notebook.teamCluster && notebook.runtimeNotebookId){
            await notebookRuntimeTerminator.terminate(notebook.teamCluster, notebook.runtimeNotebookId);
        }

        await notebookCredentialService.revokeSecretKey(notebook);
        await ScriptingNotebook.delete({
            id: notebook.id,
            team: input.teamId
        });

        eventBus.emit('notebook.deleted', {
            notebookId: input.notebookId,
            teamId: input.teamId
        });

        return null;
    }
}

export default new ScriptingService();
