import { defineErrors } from '@pollium/readable-contracts/errors';

export const ScriptingErrors = defineErrors({
    domain: 'Scripting',
    causes: {
        ClusterRequired: 400,
        DaemonUnavailable: 503,
        JupyterImageUnavailable: 503,
        JupyterUnavailable: 503,
        NotebookNotFound: 404,
        PendingNotebookNotFound: 404,
        ProxyRouteNotFound: 404,
        RuntimeNotFound: 404,
        SessionFailed: 500,
        TargetRequired: 400
    }
});
