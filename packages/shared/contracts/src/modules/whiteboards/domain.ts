import type { Ref } from '../../shared/base';
import type { User } from '../auth/domain';

export interface Whiteboard{
    _id: string;
    title: string;
    folder: string | null;
    payloadKey: string;
    // The editor itself in a list; its id when one whiteboard is read or written.
    lastEditedBy: Ref<User> | null;
    createdAt: string;
    updatedAt: string;
}

export interface WhiteboardFolder{
    _id: string;
    title: string;
    parent: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface UploadWhiteboardAssetResponse{
    assetId: string;
    uploadUrl: string;
    expiresAt: string;
}
