import { Route, Status } from '@pollium/readable/http/Controller';
import { Body, Pagination, IdParam, Param, Query, type Page } from '@pollium/readable/http/params';
import { Middleware } from '@pollium/readable/http/middleware';
import { RawResponse } from '@pollium/readable/http/responses';
import { AuthenticatedController } from '@pollium/readable/auth/guards';
import { CurrentUser } from '@pollium/readable/auth/params';
import { teamScoped } from '@modules/team/guards/team-scoped';
import { TeamArea } from '@volt/contracts/modules/team/access';
import whiteboardService, { WHITEBOARD_PAGE } from '@modules/whiteboards/services/WhiteboardService';
import whiteboardFolderService, { WHITEBOARD_FOLDER_PAGE } from '@modules/whiteboards/services/WhiteboardFolderService';
import { whiteboardRoutes } from '@volt/contracts/modules/whiteboards/routes';
import type {
    CreateWhiteboardInput,
    UpdateWhiteboardInput,
    MoveWhiteboardInput,
    CreateWhiteboardFolderInput,
    UpdateWhiteboardFolderInput,
    UploadWhiteboardAssetInput,
    SaveWhiteboardStateInput
} from '@volt/contracts/modules/whiteboards/http';

// A board's scene, with the shapes and the embedded images it holds, outgrows the JSON limit of others.
const STATE_BODY_LIMIT = 10 * 1024 * 1024;

@Middleware(teamScoped(TeamArea.Whiteboard))
export default class WhiteboardController extends AuthenticatedController {
    @Route(whiteboardRoutes.create)
    @Status(201)
    createWhiteboard(
        @IdParam('teamId') teamId: string,
        @CurrentUser() userId: string,
        @Body() input: CreateWhiteboardInput
    ){
        return whiteboardService.createWhiteboard(teamId, userId, input);
    }

    @Route(whiteboardRoutes.list)
    listWhiteboards(
        @IdParam('teamId') teamId: string,
        @Pagination(WHITEBOARD_PAGE) page: Page,
        @Query('folderId') folderId?: string
    ){
        return whiteboardService.listWhiteboards(teamId, { folderId }, page);
    }

    @Route(whiteboardRoutes.listFolders)
    listFolders(
        @IdParam('teamId') teamId: string,
        @Pagination(WHITEBOARD_FOLDER_PAGE) page: Page,
        @Query('parentId') parentId?: string
    ){
        return whiteboardFolderService.listFolders(teamId, { parentId }, page);
    }

    @Route(whiteboardRoutes.getFolder)
    getFolder(
        @IdParam('teamId') teamId: string,
        @IdParam('folderId') folderId: string
    ){
        return whiteboardFolderService.getFolder(teamId, folderId);
    }

    @Route(whiteboardRoutes.createFolder)
    @Status(201)
    createFolder(
        @IdParam('teamId') teamId: string,
        @CurrentUser() userId: string,
        @Body() input: CreateWhiteboardFolderInput
    ){
        return whiteboardFolderService.createFolder(teamId, userId, input);
    }

    @Route(whiteboardRoutes.updateFolder)
    updateFolder(
        @IdParam('teamId') teamId: string,
        @IdParam('folderId') folderId: string,
        @Body() input: UpdateWhiteboardFolderInput
    ){
        return whiteboardFolderService.updateFolder(teamId, folderId, input);
    }

    @Route(whiteboardRoutes.removeFolder)
    removeFolder(
        @IdParam('teamId') teamId: string,
        @IdParam('folderId') folderId: string,
        @CurrentUser() userId: string
    ){
        return whiteboardFolderService.deleteFolder(teamId, folderId, userId);
    }

    @Route(whiteboardRoutes.get)
    getWhiteboard(
        @IdParam('teamId') teamId: string,
        @IdParam('whiteboardId') whiteboardId: string
    ){
        return whiteboardService.getWhiteboard(teamId, whiteboardId);
    }

    @Route(whiteboardRoutes.update)
    updateWhiteboard(
        @IdParam('teamId') teamId: string,
        @IdParam('whiteboardId') whiteboardId: string,
        @CurrentUser() userId: string,
        @Body() input: UpdateWhiteboardInput
    ) {
        return whiteboardService.updateWhiteboard(teamId, whiteboardId, userId, input);
    }

    @Route(whiteboardRoutes.remove)
    deleteWhiteboard(
        @IdParam('teamId') teamId: string,
        @IdParam('whiteboardId') whiteboardId: string,
        @CurrentUser() userId: string
    ){
        return whiteboardService.deleteWhiteboard(teamId, whiteboardId, userId);
    }

    @Route(whiteboardRoutes.move)
    moveWhiteboard(
        @IdParam('teamId') teamId: string,
        @IdParam('whiteboardId') whiteboardId: string,
        @Body() input: MoveWhiteboardInput
    ){
        return whiteboardService.moveWhiteboard(teamId, whiteboardId, input.folderId);
    }

    @Route(whiteboardRoutes.getState)
    async getWhiteboardState(
        @IdParam('teamId') teamId: string,
        @IdParam('whiteboardId') whiteboardId: string
    ): Promise<RawResponse>{
        return new RawResponse(await whiteboardService.getWhiteboardState(teamId, whiteboardId), 'application/json', 200, {
            'cache-control': 'no-cache'
        });
    }

    @Route(whiteboardRoutes.saveState, { bodyLimit: STATE_BODY_LIMIT })
    saveWhiteboardState(
        @IdParam('teamId') teamId: string,
        @IdParam('whiteboardId') whiteboardId: string,
        @CurrentUser() userId: string,
        @Body() state: SaveWhiteboardStateInput
    ) {
        return whiteboardService.saveWhiteboardState(teamId, whiteboardId, userId, Buffer.from(JSON.stringify(state)));
    }

    @Route(whiteboardRoutes.uploadAsset)
    @Status(201)
    uploadWhiteboardAsset(
        @IdParam('teamId') teamId: string,
        @IdParam('whiteboardId') whiteboardId: string,
        @CurrentUser() userId: string,
        @Body() input: UploadWhiteboardAssetInput
    ) {
        return whiteboardService.uploadWhiteboardAsset(teamId, whiteboardId, userId, input);
    }

    @Route(whiteboardRoutes.getAsset)
    async getWhiteboardAsset(
        @IdParam('teamId') teamId: string,
        @IdParam('whiteboardId') whiteboardId: string,
        @Param('assetId') assetId: string
    ): Promise<RawResponse> {
        const asset = await whiteboardService.getWhiteboardAsset(teamId, whiteboardId, assetId);

        return new RawResponse(asset.stream, asset.mimetype || 'application/octet-stream', 200, {
            'cache-control': 'public, max-age=31536000'
        });
    }
}
