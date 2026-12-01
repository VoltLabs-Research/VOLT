import { copyFor } from '@pollium/readable-react/errors/copy';
import { WhiteboardErrors } from '@volt/contracts/modules/whiteboards/errors';

/** What the whiteboard endpoints say when they refuse; the codes every endpoint answers are the app's. */
export const whiteboardCopy = copyFor(WhiteboardErrors, {
    AssetNotFound: 'That image is no longer on the whiteboard',
    FolderNotFound: 'That folder no longer exists',
    NotFound: 'That whiteboard no longer exists',
    NotJoined: 'Still connecting to this whiteboard. Try again in a moment.',
    PayloadKeyRequired: 'This whiteboard has nowhere to keep its contents yet',
    StorageClusterRequired: 'This whiteboard has no storage cluster to keep its contents'
});
