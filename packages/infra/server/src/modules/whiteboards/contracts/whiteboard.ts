import { WhiteboardErrors } from '@volt/contracts/modules/whiteboards/errors';

export interface WhiteboardElement{
    id: string;
    version?: number;
    updated?: number;
    versionNonce?: number;
    [key: string]: unknown;
}

export type WhiteboardAppState = Record<string, unknown>;

export interface WhiteboardScene{
    revision: number;
    elements: WhiteboardElement[];
    appState: WhiteboardAppState;
}

export interface WhiteboardSceneSnapshot extends WhiteboardScene{
    whiteboardId: string;
}

export interface WhiteboardSceneDelta extends WhiteboardSceneSnapshot{
    elementOrder?: string[];
}

export const EMPTY_WHITEBOARD_SCENE: WhiteboardScene = {
    revision: 0,
    elements: [],
    appState: {}
};

export const requireWhiteboardStorageClusterId = (whiteboardId: string, storageClusterId?: string | null): string => {
    const trimmed = storageClusterId?.trim();
    if(trimmed){
        return trimmed;
    }

    throw WhiteboardErrors.StorageClusterRequired();
};

export const requireWhiteboardPayloadKey = (whiteboardId: string, payloadKey: string): string => {
    if(payloadKey){
        return payloadKey;
    }

    throw WhiteboardErrors.PayloadKeyRequired();
};
