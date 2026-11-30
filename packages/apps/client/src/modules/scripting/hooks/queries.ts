import service from '../api/scripting-service';
import { buildKeys } from '@/shared/query/query-keys';
import { createQuery } from '@/shared/query/create-query';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { scriptingRoutes } from '@volt/contracts/modules/scripting/routes';
import { useCallback } from 'react';
import type {
    CreateScriptingNotebookParams,
    CreateScriptingSessionParams,
    DeleteScriptingNotebookParams,
    NotebookIdParams,
    ListScriptingNotebooksParams,
    UpdateScriptingNotebookParams
} from '../api/scripting-service';

interface ScriptingQueryKeys {
    notebooks: ListScriptingNotebooksParams;
    notebook: NotebookIdParams;
};

const KEYS = buildKeys<ScriptingQueryKeys>('scripting');

// Named only by the notebooks listing's hook, whose listing now reads scriptingRoutes.listNotebooks.
export const scriptingNotebooksQueryKey = KEYS.notebooks;

// A notebook with its document, as the editor page opens it; the page still reads it with react-query.
export const scriptingNotebookQuery = createQuery(KEYS.notebook, service.getNotebook);

// The notebook actions the listing's hook calls as `mutateAsync(params)`. Each refreshes the team's
// notebooks, the branch above its path, so the listing on readable-react shows the change.
export const useCreateScriptingNotebookMutation = () => {
    const { run, loading } = useMutation(scriptingRoutes.createNotebook);
    const mutateAsync = useCallback(({ teamId, title, teamClusterId }: CreateScriptingNotebookParams) => (
        run({ path: { teamId }, body: { title, teamClusterId } })
    ), [run]);
    return { mutateAsync, isPending: loading };
};

export const useDeleteScriptingNotebookMutation = () => {
    const { run, loading } = useMutation(scriptingRoutes.removeNotebook);
    const mutateAsync = useCallback(({ notebookId }: DeleteScriptingNotebookParams) => run({ path: { notebookId } }), [run]);
    return { mutateAsync, isPending: loading };
};

export const useUpdateScriptingNotebookMutation = () => {
    const { run, loading } = useMutation(scriptingRoutes.updateNotebook);
    const mutateAsync = useCallback(({ notebookId, ...body }: UpdateScriptingNotebookParams) => (
        run({ path: { notebookId }, body })
    ), [run]);
    return { mutateAsync, isPending: loading };
};

export const useCreateScriptingSessionMutation = () => {
    const { run, loading } = useMutation(scriptingRoutes.createJupyterSession);
    const mutateAsync = useCallback((body: CreateScriptingSessionParams) => run({ body }), [run]);
    return { mutateAsync, isPending: loading };
};
