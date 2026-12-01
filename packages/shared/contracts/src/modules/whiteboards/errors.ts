import { defineErrors } from '@pollium/readable-contracts/errors';

export const WhiteboardErrors = defineErrors({
    domain: 'Whiteboard',
    causes: {
        AssetNotFound: 404,
        FolderNotFound: 404,
        NotFound: 404,
        NotJoined: 409,
        PayloadKeyRequired: 409,
        StorageClusterRequired: 409
    }
});
