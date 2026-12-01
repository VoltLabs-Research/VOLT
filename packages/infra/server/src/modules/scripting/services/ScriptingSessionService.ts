import { RuntimeError } from '@pollium/readable/app/errors';
import ScriptingNotebook from '@modules/scripting/models/ScriptingNotebook';
import daemonScriptingSessionOrchestrator from '@modules/scripting/services/DaemonScriptingSessionOrchestrator';
import type { ScriptingSessionStartInput } from '@modules/scripting/services/DaemonScriptingSessionOrchestrator';
import scriptingSessionLock from '@modules/scripting/services/ScriptingSessionLock';
import type { ScriptingSessionLockLease } from '@modules/scripting/services/ScriptingSessionLock';
import notebookCredentialService from '@modules/scripting/services/NotebookCredentialService';
import notebookRuntimeTerminator from '@modules/scripting/services/NotebookRuntimeTerminator';
import scriptingSessionNotebookResolver from '@modules/scripting/services/ScriptingSessionNotebookResolver';
import { ScriptingJupyterAccessTokenService } from '@modules/scripting/services/ScriptingJupyterAccessTokenService';
import { attachScriptingJupyterAccessGrant } from '@modules/scripting/services/ScriptingJupyterAccessGrant';
import type { ScriptingJupyterAccessGrant } from '@modules/scripting/services/ScriptingJupyterAccessGrant';
import { buildJupyterProxyUrl, findNotebookExposure } from '@modules/scripting/services/ScriptingJupyterProxySupport';
import type { CreateJupyterSessionInput } from '@modules/scripting/contracts/notebook-session';
import type { NotebookIdentityInput } from '@modules/scripting/contracts/scripting-notebook';
import type {
    CreateScriptingJupyterSessionResponse,
    DeleteScriptingSessionResponse,
    GetScriptingSessionStatusResponse,
    NotebookContainerStage
} from '@volt/contracts/modules/scripting/domain';
import teamClusterExposureRegistryService from '@modules/cluster/services/team-cluster/TeamClusterExposureRegistryService';
import teamClusterSelectionService from '@modules/cluster/services/team-cluster/TeamClusterSelectionService';
import { ScriptingErrors } from '@volt/contracts/modules/scripting/errors';
import { upstreamCodeOf } from '@shared/errors/upstream-error';
import type { DaemonDockerErrors } from '@volt/contracts/modules/cluster/daemon-errors';
import type { ErrorCode } from '@pollium/readable-contracts/errors';

const LOCK_TTL_MS = 90_000;

interface GetSessionStatusInput extends NotebookIdentityInput{
    userId: string;
}

interface CreateJupyterSessionResult extends CreateScriptingJupyterSessionResponse{
    accessGrant?: ScriptingJupyterAccessGrant;
}

interface GetSessionStatusResult extends GetScriptingSessionStatusResponse{
    accessGrant?: ScriptingJupyterAccessGrant;
}

interface DeleteSessionResult extends DeleteScriptingSessionResponse{
    runtimeNotebookId?: string;
}

const PENDING_JUPYTER_SESSION: CreateJupyterSessionResult = {
    notebookId: '',
    jupyter: {
        url: '',
        ready: false,
        containerStage: 'creating'
    }
};

const buildLockKey = (input: CreateJupyterSessionInput): string | null => {
    if(input.trajectoryId){
        return `lock:jupyter:${input.teamId}:trajectory:${input.trajectoryId}`;
    }
    if(input.notebookId){
        return `lock:jupyter:${input.teamId}:notebook:${input.notebookId}`;
    }

    return null;
};

const IMAGE_PULL_FAILED: ErrorCode<typeof DaemonDockerErrors> = 'DaemonDocker::ImagePullFailed';

const mapSessionError = (error: unknown): RuntimeError => {
    if(upstreamCodeOf(error) === IMAGE_PULL_FAILED){
        return ScriptingErrors.JupyterImageUnavailable();
    }
    if(error instanceof RuntimeError){
        return error;
    }
    if(error instanceof Error){
        const isDaemonError = error.message.includes('daemon')
            || error.message.includes('Daemon')
            || error.message.includes('Timed out')
            || error.message.includes('connection was lost');
        if(isDaemonError) return ScriptingErrors.DaemonUnavailable();
    }

    return ScriptingErrors.SessionFailed();
};

class ScriptingSessionService{
    #accessToken = new ScriptingJupyterAccessTokenService();
    async createJupyterSession(input: CreateJupyterSessionInput): Promise<CreateJupyterSessionResult>{
        const lockKey = buildLockKey(input);
        if(!lockKey){
            throw ScriptingErrors.TargetRequired();
        }

        let lease: ScriptingSessionLockLease | null = null;
        try{
            lease = await scriptingSessionLock.acquire(lockKey, LOCK_TTL_MS);
            if(!lease){
                return {
                    ...PENDING_JUPYTER_SESSION,
                    notebookId: await scriptingSessionNotebookResolver.resolvePendingNotebookId(input)
                };
            }

            const notebook = await scriptingSessionNotebookResolver.resolve(input);
            if(!notebook.teamCluster){
                throw ScriptingErrors.ClusterRequired();
            }

            const secretKey = await notebookCredentialService.resolveSecretKey(notebook, input.userId);
            const sessionInput: ScriptingSessionStartInput = {
                teamId: input.teamId,
                teamClusterId: await teamClusterSelectionService.resolveConnectedClusterId(input.teamId, notebook.teamCluster),
                userId: input.userId,
                notebookId: notebook.id,
                trajectoryId: notebook.trajectory,
                secretKey,
                notebook: {
                    notebookPath: notebook.notebookPath,
                    content: notebook.content
                }
            };
            const session = await daemonScriptingSessionOrchestrator.startSession(sessionInput);

            return attachScriptingJupyterAccessGrant({
                notebookId: notebook.id,
                jupyter: session.jupyter
            }, session.accessGrant);
        }catch(error){
            throw mapSessionError(error);
        }finally{
            await lease?.release();
        }
    }

    async getSessionStatus(input: GetSessionStatusInput): Promise<GetSessionStatusResult>{
        const notebook = await ScriptingNotebook.findOneBy({
            id: input.notebookId,
            team: input.teamId
        });
        if(!notebook){
            throw ScriptingErrors.NotebookNotFound();
        }

        const notebookId = notebook.id;
        const runtimeNotebookId = notebook.runtimeNotebookId;

        if(!runtimeNotebookId){
            return {
                ...PENDING_JUPYTER_SESSION,
                notebookId
            };
        }

        const accessGrant = await this.#accessToken.createAccessGrant({
            teamId: input.teamId,
            runtimeNotebookId,
            userId: input.userId
        });
        const url = buildJupyterProxyUrl({
            teamId: input.teamId,
            runtimeNotebookId,
            notebookPath: notebook.notebookPath,
            accessToken: accessGrant.token
        });
        const exposures = notebook.teamCluster
            ? teamClusterExposureRegistryService.listTeamClusterExposures(notebook.teamCluster)
            : [];
        const match = findNotebookExposure(exposures, runtimeNotebookId);
        const startedStage: NotebookContainerStage = match?.ready ? 'ready' : 'starting';

        return attachScriptingJupyterAccessGrant({
            notebookId,
            jupyter: {
                ready: Boolean(match?.ready),
                url,
                containerStage: notebook.teamCluster ? startedStage : 'creating'
            }
        }, accessGrant);
    }

    async deleteSession(input: NotebookIdentityInput): Promise<DeleteSessionResult>{
        const notebook = await ScriptingNotebook.findOneBy({
            id: input.notebookId,
            team: input.teamId
        });
        if(!notebook){
            throw ScriptingErrors.NotebookNotFound();
        }

        const runtimeNotebookId = notebook.runtimeNotebookId;

        if(runtimeNotebookId && notebook.teamCluster){
            await notebookRuntimeTerminator.terminate(notebook.teamCluster, runtimeNotebookId);
        }

        return {
            notebookId: notebook.id,
            deleted: Boolean(runtimeNotebookId),
            runtimeNotebookId: runtimeNotebookId || undefined
        };
    }
}

export default new ScriptingSessionService();
