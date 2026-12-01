import { Route, Status } from '@pollium/readable/http/Controller';
import { Body, Pagination, IdParam, Query, Reply, Req, type Page } from '@pollium/readable/http/params';
import { Middleware } from '@pollium/readable/http/middleware';
import { AuthenticatedController } from '@pollium/readable/auth/guards';
import { CurrentUser } from '@pollium/readable/auth/params';
import { teamScoped } from '@modules/team/guards/team-scoped';
import { Resource } from '@core/constants/resources';
import scriptingService, { SCRIPTING_NOTEBOOK_PAGE } from '@modules/scripting/services/ScriptingService';
import scriptingSessionService from '@modules/scripting/services/ScriptingSessionService';
import notebookKernelService from '@modules/scripting/services/NotebookKernelService';
import { clearJupyterProxyAccessCookie, setJupyterProxyAccessCookie } from '@modules/scripting/services/ScriptingJupyterProxySupport';
import { scriptingRoutes } from '@volt/contracts/modules/scripting/routes';
import type { ScriptingNotebookScope } from '@volt/contracts/modules/scripting/domain';
import type {
    CreateScriptingNotebookInput,
    UpdateScriptingNotebookInput,
    CreateScriptingJupyterSessionInput
} from '@volt/contracts/modules/scripting/http';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { IValidation } from 'typia';

// A notebook's document, with the images its outputs hold: larger than the JSON bodies of other requests.
const NOTEBOOK_DOCUMENT_LIMIT = 64 * 1024 * 1024;

// The document is checked as a notebook by the service, which answers its own code for a bad one.
const notebookDocument = (input: unknown): IValidation<unknown> => ({
    success: true,
    data: input
});

@Middleware(teamScoped(Resource.SCRIPTING))
export default class ScriptingController extends AuthenticatedController {
    @Route(scriptingRoutes.listNotebooks)
    listNotebooks(
        @IdParam('teamId') teamId: string,
        @Pagination(SCRIPTING_NOTEBOOK_PAGE) page: Page,
        @Query('trajectoryId') trajectoryId?: string,
        @Query('scope') scope?: ScriptingNotebookScope
    ) {
        return scriptingService.listNotebooks({
            teamId,
            trajectoryId,
            scope
        }, page);
    }

    @Route(scriptingRoutes.createNotebook)
    @Status(201)
    createNotebook(
        @IdParam('teamId') teamId: string,
        @CurrentUser() userId: string,
        @Body() input: CreateScriptingNotebookInput
    ) {
        return scriptingService.createNotebook({
            teamId,
            userId,
            title: input.title,
            teamClusterId: input.teamClusterId
        });
    }

    @Route(scriptingRoutes.updateNotebook)
    updateNotebook(
        @IdParam('teamId') teamId: string,
        @IdParam('notebookId') notebookId: string,
        @Body() input: UpdateScriptingNotebookInput
    ) {
        return scriptingService.updateNotebook({
            teamId,
            notebookId,
            title: input.title,
            teamClusterId: input.teamClusterId,
            containerResources: input.containerResources
        });
    }

    @Route(scriptingRoutes.getNotebook)
    getNotebook(
        @IdParam('teamId') teamId: string,
        @IdParam('notebookId') notebookId: string
    ) {
        return scriptingService.getNotebook({
            teamId,
            notebookId
        });
    }

    @Route(scriptingRoutes.saveNotebookContent, { bodyLimit: NOTEBOOK_DOCUMENT_LIMIT })
    saveNotebookContent(
        @IdParam('teamId') teamId: string,
        @IdParam('notebookId') notebookId: string,
        @Body(notebookDocument) content: unknown
    ) {
        return scriptingService.saveNotebookContent({
            teamId,
            notebookId,
            content
        });
    }

    @Route(scriptingRoutes.createNotebookKernel)
    createNotebookKernel(
        @IdParam('teamId') teamId: string,
        @IdParam('notebookId') notebookId: string,
        @CurrentUser() userId: string
    ) {
        return notebookKernelService.createEnvironment({
            teamId,
            notebookId,
            userId
        });
    }

    @Route(scriptingRoutes.removeNotebook)
    async removeNotebook(
        @IdParam('teamId') teamId: string,
        @IdParam('notebookId') notebookId: string
    ){
        await scriptingService.deleteNotebook({
            teamId,
            notebookId
        });
    }

    // The session answers carry the cookie the Jupyter proxy reads on the websocket upgrade.
    @Route(scriptingRoutes.getSessionStatus)
    async getSessionStatus(
        @IdParam('teamId') teamId: string,
        @IdParam('notebookId') notebookId: string,
        @CurrentUser() userId: string,
        @Req() req: FastifyRequest,
        @Reply() reply: FastifyReply
    ) {
        const { accessGrant, ...status } = await scriptingSessionService.getSessionStatus({
            teamId,
            notebookId,
            userId
        });

        if (accessGrant) {
            setJupyterProxyAccessCookie(req, reply, accessGrant);
        }

        return status;
    }

    @Route(scriptingRoutes.deleteSession)
    async deleteSession(
        @IdParam('teamId') teamId: string,
        @IdParam('notebookId') notebookId: string,
        @Req() req: FastifyRequest,
        @Reply() reply: FastifyReply
    ) {
        const { runtimeNotebookId, ...result } = await scriptingSessionService.deleteSession({
            teamId,
            notebookId
        });

        if (runtimeNotebookId) {
            clearJupyterProxyAccessCookie(req, reply, teamId, runtimeNotebookId);
        }

        return result;
    }

    @Route(scriptingRoutes.createJupyterSession)
    @Status(201)
    async createJupyterSession(
        @IdParam('teamId') teamId: string,
        @CurrentUser() userId: string,
        @Body() input: CreateScriptingJupyterSessionInput,
        @Req() req: FastifyRequest,
        @Reply() reply: FastifyReply
    ) {
        const { accessGrant, ...session } = await scriptingSessionService.createJupyterSession({
            teamId,
            userId,
            notebookId: input.notebookId,
            trajectoryId: input.trajectoryId,
            teamClusterId: input.teamClusterId
        });

        if (accessGrant) {
            setJupyterProxyAccessCookie(req, reply, accessGrant);
        }

        return session;
    }
}
