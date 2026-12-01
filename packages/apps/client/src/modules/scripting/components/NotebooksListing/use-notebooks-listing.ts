import { RENAME_SCRIPTING_NOTEBOOK_MODAL_ID, SCRIPTING_NOTEBOOK_DEPLOYMENT_MODAL_ID } from '@/modules/scripting/contracts/modal-ids';
import { scriptingCopy } from '@/modules/scripting/i18n/errors';
import { call } from '@pollium/readable-react/http/call';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { scriptingRoutes } from '@volt/contracts/modules/scripting/routes';
import { isAccessDeniedError } from '@/shared/errors/core/report-error';
import { useSelectedTeamId } from '@/modules/team/hooks/team/use-selected-team';
import { useTeamClusters } from '@/modules/cluster/hooks/team-cluster/queries';
import { closeModal, openModal } from '@/shared/ui/modal/use-modal-store';
import { showPromise } from '@/shared/ui/hooks/toast';
import { createCrudToastOptions } from '@/shared/ui/utils/toast-options';
import useListingActions from '@/shared/ui/hooks/use-listing-actions';
import useRenameEntityModal from '@/shared/ui/hooks/use-rename-entity-modal';
import {
    JUPYTER_SESSION_PENDING_MESSAGE,
    JUPYTER_SESSION_TIMEOUT_MESSAGE,
    getJupyterStartErrorMessage,
    startAndWaitForReadyScriptingSession
} from '../../utils/jupyter-session';
import { renderNotebookStartupTab } from '../../utils/notebook-startup-tab';
import {
    getDeleteConfirmationMessage,
    getNotebookTeamClusterId,
    getNotebookTrajectoryId
} from '../../utils/notebooks';
import { FolderOpen, Pencil } from 'lucide-react';
import { useCallback, useState } from 'react';
import { sileo } from 'sileo';
import type {
    ScriptingNotebook
} from '@volt/contracts/modules/scripting/domain';
import type { ScriptingNotebookDeploymentModalRequest } from '@/modules/scripting/contracts/notebook-deployment';
import { localStackMode } from '@/modules/local-stack/services/local-stack-mode';
import { useNavigate } from 'react-router-dom';
import { TeamArea } from '@volt/contracts/modules/team/access';
import { readAccess, writeAccess } from '@/modules/team/utils/team/team-access';

const NEW_TAB_BLOCKED_ERROR = 'Unable to open a new tab. Please allow pop-ups for this site.';

const DELETE_NOTEBOOK_TOAST = {
    ...createCrudToastOptions({ action: 'Deleting', subject: 'Notebook' }),
    copy: scriptingCopy
};

const CREATE_NOTEBOOK_TOAST = {
    loading: { title: 'Creating notebook...' },
    success: { title: 'Notebook created successfully' },
    error: { title: 'Failed to create notebook' },
    copy: scriptingCopy
};

const RENAME_NOTEBOOK_TOAST = {
    ...createCrudToastOptions({ action: 'Renaming', subject: 'Notebook' }),
    copy: scriptingCopy
};

const SAVE_NOTEBOOK_DEPLOYMENT_TOAST = { ...createCrudToastOptions({
    action: 'Saving',
    subject: 'notebook deployment',
    success: 'Notebook deployment saved successfully'
}), copy: scriptingCopy };

// Where the client runs its stack, notebooks open in its own editor, with their kernels in this
// window; on a server, in Jupyter on one of the team's clusters.
const opensInBrowser = localStackMode.isEnabled();

export const notebookEditorPath = (notebookId: string): string => `/dashboard/notebooks/${encodeURIComponent(notebookId)}`;

const useNotebooksListing = () => {
    const navigate = useNavigate();
    const teamId = useSelectedTeamId();
    // Each refreshes the team's notebooks, the branch above its path, so the listing shows the change.
    const { run: createNotebook } = useMutation(scriptingRoutes.createNotebook);
    const { run: createScriptingSession } = useMutation(scriptingRoutes.createJupyterSession);
    const { run: deleteNotebook } = useMutation(scriptingRoutes.removeNotebook);
    const { run: updateNotebook } = useMutation(scriptingRoutes.updateNotebook);
    const [deploymentModalRequest, setDeploymentModalRequest] = useState<ScriptingNotebookDeploymentModalRequest | null>(null);
    const { data: teamClustersPage } = useTeamClusters(opensInBrowser ? null : teamId);
    // A team with a single cluster has nothing to choose, so its notebooks go there without asking.
    const teamClusters = teamClustersPage?.items;
    const onlyTeamClusterId = teamClusters?.length === 1 ? teamClusters[0]._id : null;

    const handleDeploymentModalClose = useCallback(() => {
        closeModal(SCRIPTING_NOTEBOOK_DEPLOYMENT_MODAL_ID);
        setDeploymentModalRequest(null);
    }, []);

    const openDeploymentModal = useCallback((request: ScriptingNotebookDeploymentModalRequest) => {
        setDeploymentModalRequest(request);
        openModal(SCRIPTING_NOTEBOOK_DEPLOYMENT_MODAL_ID);
    }, []);

    // With teamClusterId, the notebook is moved to that cluster first, after its tab is open so the tab isn't blocked as a popup.
    const launchNotebookInNewTab = useCallback(async (notebook: ScriptingNotebook, teamClusterId?: string) => {
        if (!teamId) {
            return;
        }

        const notebookTab = window.open('about:blank', '_blank');
        if (!notebookTab) {
            sileo.error({
                title: 'Unable to open notebook',
                description: NEW_TAB_BLOCKED_ERROR
            });
            return;
        }

        notebookTab.opener = null;
        renderNotebookStartupTab(notebookTab, {
            title: 'Opening notebook...',
            description: JUPYTER_SESSION_PENDING_MESSAGE
        });

        try {
            if (teamClusterId) {
                await updateNotebook({
                    path: { notebookId: notebook._id },
                    body: { teamClusterId }
                });
            }

            const result = await startAndWaitForReadyScriptingSession({
                createSession: () => createScriptingSession({
                    body: { notebookId: notebook._id }
                }),
                readSession: () => call(scriptingRoutes.getSessionStatus, { path: { notebookId: notebook._id } })
            }, {
                isCancelled: () => notebookTab.closed
            });

            if (notebookTab.closed) {
                return;
            }

            if (result.timedOut || !result.session.jupyter.ready) {
                renderNotebookStartupTab(notebookTab, {
                    title: 'Notebook is still starting',
                    description: JUPYTER_SESSION_TIMEOUT_MESSAGE
                });
                sileo.error({
                    title: 'Jupyter is still starting',
                    description: JUPYTER_SESSION_TIMEOUT_MESSAGE
                });
                return;
            }

            notebookTab.location.replace(result.session.jupyter.url);
        } catch (error: unknown) {
            notebookTab.close();

            if (isAccessDeniedError(error)) {
                return;
            }

            sileo.error({
                title: 'Failed to start Jupyter session',
                description: getJupyterStartErrorMessage(error)
            });
        }
    }, [createScriptingSession, teamId, updateNotebook]);

    const handleCreate = useCallback(async () => {
        if (!teamId) {
            return;
        }

        // Its kernel runs here: there is no cluster to choose.
        if (opensInBrowser) {
            const notebook = await showPromise(createNotebook({ path: { teamId }, body: {} }), CREATE_NOTEBOOK_TOAST);
            navigate(notebookEditorPath(notebook._id));
            return;
        }

        if (onlyTeamClusterId) {
            await showPromise(
                createNotebook({
                    path: { teamId },
                    body: { teamClusterId: onlyTeamClusterId }
                }),
                CREATE_NOTEBOOK_TOAST
            );
            return;
        }

        openDeploymentModal({
            teamId,
            title: 'Create Notebook',
            description: 'Choose the cluster for this notebook before saving it.',
            confirmLabel: 'Create notebook',
            onSubmit: async ({ teamClusterId }) => {
                await showPromise(
                    createNotebook({
                        path: { teamId },
                        body: { teamClusterId }
                    }),
                    CREATE_NOTEBOOK_TOAST
                );
            }
        });
    }, [teamId, createNotebook, navigate, onlyTeamClusterId, openDeploymentModal]);

    const {
        renamingEntity: renamingNotebook,
        handleRenameOpen,
        handleRenameClose,
        handleRenameSubmit
    } = useRenameEntityModal({
        modalId: RENAME_SCRIPTING_NOTEBOOK_MODAL_ID,
        updateEntity: updateNotebook,
        getUpdateParams: (notebook: ScriptingNotebook, title) => ({
            path: { notebookId: notebook._id },
            body: { title }
        }),
        renameToast: RENAME_NOTEBOOK_TOAST
    });

    const handleOpenInNewTab = useCallback(async (notebook: ScriptingNotebook) => {
        if (opensInBrowser) {
            navigate(notebookEditorPath(notebook._id));
            return;
        }

        const trajectoryId = getNotebookTrajectoryId(notebook);

        if (trajectoryId) {
            navigate(`/canvas/${trajectoryId}?workspace=scripting&notebook=${encodeURIComponent(notebook._id)}`);
            return;
        }

        if (!teamId) {
            return;
        }

        if (!getNotebookTeamClusterId(notebook)) {
            if (onlyTeamClusterId) {
                await launchNotebookInNewTab(notebook, onlyTeamClusterId);
                return;
            }

            openDeploymentModal({
                teamId,
                notebook,
                title: 'Configure Notebook Deployment',
                description: 'Select the cluster this notebook should use before opening Jupyter.',
                confirmLabel: 'Save and open',
                onSubmit: async ({ teamClusterId }) => {
                    const updatedNotebook = await showPromise(
                        updateNotebook({
                            path: { notebookId: notebook._id },
                            body: { teamClusterId }
                        }),
                        SAVE_NOTEBOOK_DEPLOYMENT_TOAST
                    );
                    await launchNotebookInNewTab(updatedNotebook);
                }
            });
            return;
        }

        await launchNotebookInNewTab(notebook);
    }, [launchNotebookInNewTab, navigate, onlyTeamClusterId, openDeploymentModal, teamId, updateNotebook]);

    const { getMenuOptions } = useListingActions<ScriptingNotebook>({
        actions: {
            open: {
                label: opensInBrowser ? 'Open' : 'Open in new Tab',
                icon: FolderOpen,
                handler: async ({ item: notebook }) => {
                    await handleOpenInNewTab(notebook);
                },
                requiredAccess: readAccess(TeamArea.Scripting)
            },
            rename: {
                label: 'Rename',
                icon: Pencil,
                handler: ({ item: notebook }) => {
                    handleRenameOpen(notebook);
                },
                requiredAccess: writeAccess(TeamArea.Scripting)
            },
            delete: {
                variant: 'danger',
                handler: async ({ item: notebook }) => {
                    await showPromise(
                        deleteNotebook({ path: { notebookId: notebook._id } }),
                        DELETE_NOTEBOOK_TOAST
                    );
                },
                confirm: ({ selectedItems }) => getDeleteConfirmationMessage(selectedItems),
                requiredAccess: writeAccess(TeamArea.Scripting)
            }
        }
    });

    // A click opens the notebook as the menu's Open does. Its tab is opened inside this click, before any await, so it isn't blocked as a popup.
    const handleItemClick = useCallback((notebook: ScriptingNotebook): boolean => {
        void handleOpenInNewTab(notebook);
        return true;
    }, [handleOpenInNewTab]);

    return {
        opensInBrowser,
        getMenuOptions,
        handleItemClick,
        handleCreate,
        handleDeploymentModalClose,
        handleRenameClose,
        handleRenameSubmit,
        deploymentModalRequest,
        renamingNotebook
    };
};

export default useNotebooksListing;
