import { call } from '@pollium/readable-react/http/call';
import { scriptingRoutes } from '@volt/contracts/modules/scripting/routes';

import type { PageOf } from '@pollium/readable-contracts/http';
import type { ScriptingNotebook, ScriptingNotebookContainerResources } from '@volt/contracts/modules/scripting/domain';
import type { ScriptingNotebookScope } from '@volt/contracts/modules/scripting/domain';
import type {
    CreateScriptingJupyterSessionResponse,
    GetScriptingSessionStatusResponse,
    ScriptingNotebookWithContent
} from '@volt/contracts/modules/scripting/domain';

export interface CreateScriptingNotebookParams {
    teamId: string;
    title?: string;
    // A connected cluster of the team's when absent.
    teamClusterId?: string;
}

export interface NotebookIdParams {
    notebookId: string;
}

export interface CreateScriptingSessionParams {
    trajectoryId?: string;
    notebookId?: string;
    teamClusterId?: string;
}

export interface DeleteScriptingNotebookParams {
    notebookId: string;
}

export interface ListScriptingNotebooksParams {
    scope?: ScriptingNotebookScope;
    page?: number;
    limit?: number;
}

export interface UpdateScriptingNotebookParams {
    notebookId: string;
    title?: string;
    teamClusterId?: string;
    containerResources?: ScriptingNotebookContainerResources;
}

interface ReadNotebookSessionStatusParams {
    notebookId: string;
}

// The calls the notebooks listing and the editor page still make through react-query; the module's
// own code reads scriptingRoutes.
const scriptingService = {
    listNotebooks: ({ scope, page, limit }: ListScriptingNotebooksParams): Promise<PageOf<ScriptingNotebook>> => (
        call(scriptingRoutes.listNotebooks, { query: { ...(scope ? { scope } : {}), ...(page ? { page } : {}), ...(limit ? { limit } : {}) } })
    ),
    createNotebook: ({ teamId, title, teamClusterId }: CreateScriptingNotebookParams): Promise<ScriptingNotebook> => (
        call(scriptingRoutes.createNotebook, { path: { teamId }, body: { title, teamClusterId } })
    ),
    updateNotebook: ({ notebookId, title, teamClusterId, containerResources }: UpdateScriptingNotebookParams): Promise<ScriptingNotebook> => (
        call(scriptingRoutes.updateNotebook, { path: { notebookId }, body: { title, teamClusterId, containerResources } })
    ),
    deleteNotebook: ({ notebookId }: DeleteScriptingNotebookParams): Promise<void> => (
        call(scriptingRoutes.removeNotebook, { path: { notebookId } })
    ),
    getNotebook: ({ notebookId }: NotebookIdParams): Promise<ScriptingNotebookWithContent> => (
        call(scriptingRoutes.getNotebook, { path: { notebookId } })
    ),
    createSession: (body: CreateScriptingSessionParams): Promise<CreateScriptingJupyterSessionResponse> => (
        call(scriptingRoutes.createJupyterSession, { body })
    ),
    readNotebookSessionStatus: ({ notebookId }: ReadNotebookSessionStatusParams): Promise<GetScriptingSessionStatusResponse> => (
        call(scriptingRoutes.getSessionStatus, { path: { notebookId } })
    )
};

export default scriptingService;
