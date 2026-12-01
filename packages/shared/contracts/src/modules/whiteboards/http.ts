import type { PageQuery } from '@pollium/readable-contracts/http';

export interface CreateWhiteboardInput{
    title: string;
    folderId?: string | null;
}

export interface UpdateWhiteboardInput{
    title?: string;
}

export interface MoveWhiteboardInput{
    folderId: string | null;
}

export interface CreateWhiteboardFolderInput{
    title: string;
    parentId?: string | null;
}

export interface UpdateWhiteboardFolderInput{
    title: string;
}

export interface UploadWhiteboardAssetInput{
    fileName: string;
    size: number;
    type?: string;
}

// An element as Excalidraw writes it: the server merges a scene's elements by id and keeps the rest.
export interface WhiteboardStateElement{
    id: string;
    version?: number;
    updated?: number;
    versionNonce?: number;
    [key: string]: unknown;
}

// The scene the server stores as the whiteboard's state, which a live session reads back.
export interface SaveWhiteboardStateInput{
    revision: number;
    elements: WhiteboardStateElement[];
    appState: Record<string, unknown>;
}

export interface WhiteboardListQuery extends PageQuery{
    // A folder's id, or `root` for the whiteboards in no folder.
    folderId?: string;
}

export interface WhiteboardFolderListQuery extends PageQuery{
    parentId?: string;
}
