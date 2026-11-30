import { call } from '@pollium/readable-react/http/call';
import { scriptingRoutes } from '@volt/contracts/modules/scripting/routes';

import type { PageOf } from '@pollium/readable-contracts/http';
import type { ScriptingNotebook, ScriptingNotebookContainerResources } from '@volt/contracts/modules/scripting/domain';
import type { ScriptingNotebookScope } from '@volt/contracts/modules/scripting/domain';
import type {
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

// The reads the notebooks listing's hook and the editor page still make outside readable-react's
// hooks; the module's own code reads scriptingRoutes.
const scriptingService = {
    listNotebooks: ({ scope, page, limit }: ListScriptingNotebooksParams): Promise<PageOf<ScriptingNotebook>> => (
        call(scriptingRoutes.listNotebooks, { query: { ...(scope ? { scope } : {}), ...(page ? { page } : {}), ...(limit ? { limit } : {}) } })
    ),
    getNotebook: ({ notebookId }: NotebookIdParams): Promise<ScriptingNotebookWithContent> => (
        call(scriptingRoutes.getNotebook, { path: { notebookId } })
    ),
    readNotebookSessionStatus: ({ notebookId }: ReadNotebookSessionStatusParams): Promise<GetScriptingSessionStatusResponse> => (
        call(scriptingRoutes.getSessionStatus, { path: { notebookId } })
    )
};

export default scriptingService;
