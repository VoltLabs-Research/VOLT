import { get, post, patch, del } from '@pollium/readable-contracts/routing';
import type { PageOf } from '@pollium/readable-contracts/http';
import type {
    CreateWhiteboardInput,
    UpdateWhiteboardInput,
    MoveWhiteboardInput,
    CreateWhiteboardFolderInput,
    UpdateWhiteboardFolderInput,
    UploadWhiteboardAssetInput,
    SaveWhiteboardStateInput,
    WhiteboardListQuery,
    WhiteboardFolderListQuery
} from './http';
import type {
    Whiteboard,
    UploadWhiteboardAssetResponse,
    WhiteboardFolder
} from './domain';

export const whiteboardRoutes = {
    create: post<CreateWhiteboardInput, Whiteboard>('/api/teams/:teamId/whiteboards'),
    list: get<PageOf<Whiteboard>, WhiteboardListQuery>('/api/teams/:teamId/whiteboards'),

    listFolders: get<PageOf<WhiteboardFolder>, WhiteboardFolderListQuery>('/api/teams/:teamId/whiteboard-folders'),
    getFolder: get<WhiteboardFolder>('/api/teams/:teamId/whiteboard-folders/:folderId'),
    createFolder: post<CreateWhiteboardFolderInput, WhiteboardFolder>('/api/teams/:teamId/whiteboard-folders'),
    updateFolder: patch<UpdateWhiteboardFolderInput, WhiteboardFolder>('/api/teams/:teamId/whiteboard-folders/:folderId'),
    removeFolder: del('/api/teams/:teamId/whiteboard-folders/:folderId'),

    get: get<Whiteboard>('/api/teams/:teamId/whiteboards/:whiteboardId'),
    update: patch<UpdateWhiteboardInput, Whiteboard>('/api/teams/:teamId/whiteboards/:whiteboardId'),
    remove: del('/api/teams/:teamId/whiteboards/:whiteboardId'),
    move: patch<MoveWhiteboardInput>('/api/teams/:teamId/whiteboards/:whiteboardId/folder'),

    getState: get<void>('/api/teams/:teamId/whiteboards/:whiteboardId/state'),
    saveState: patch<SaveWhiteboardStateInput>('/api/teams/:teamId/whiteboards/:whiteboardId/state'),

    uploadAsset: post<UploadWhiteboardAssetInput, UploadWhiteboardAssetResponse>('/api/teams/:teamId/whiteboards/:whiteboardId/assets'),
    getAsset: get<void>('/api/teams/:teamId/whiteboards/:whiteboardId/assets/:assetId')
} as const;
