import { copyFor } from '@pollium/readable-react/errors/copy';
import { ScriptingErrors } from '@volt/contracts/modules/scripting/errors';

/** What the notebook endpoints say when they refuse; the codes every endpoint answers are the app's. */
export const scriptingCopy = copyFor(ScriptingErrors, {
    ClusterRequired: 'Choose a cluster for this notebook first',
    DaemonUnavailable: 'The notebook\'s cluster is not connected right now',
    JupyterImageUnavailable: 'The cluster could not download its Jupyter image. Check that it can reach the image registry and has room for the image.',
    JupyterUnavailable: 'Jupyter is not available on this cluster',
    NotebookNotFound: 'That notebook no longer exists',
    PendingNotebookNotFound: 'That notebook is still being created. Try again in a moment.',
    ProxyRouteNotFound: 'That Jupyter session has ended',
    RuntimeNotFound: 'The notebook\'s runtime is no longer running',
    SessionFailed: 'Jupyter could not be started',
    TargetRequired: 'Pick a notebook or a trajectory to open in Jupyter'
});
