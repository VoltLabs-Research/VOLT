import { RENAME_WHITEBOARD_MODAL_ID } from '@/modules/whiteboards/contracts/modal-ids';
import { whiteboardCopy } from '@/modules/whiteboards/i18n/errors';
import useTeamAccess from '@/modules/team/hooks/team/use-team-access';
import { SOCKET_WHITEBOARD_EVENTS } from '@/modules/socket/events/whiteboards';
import useSocketEvent from '@/modules/socket/hooks/use-socket-event';
import { invalidate, useMutation } from '@pollium/readable-react/query/useMutation';
import { whiteboardRoutes } from '@volt/contracts/modules/whiteboards/routes';
import useFolderedResourceListing from '@/shared/ui/hooks/use-foldered-resource-listing';
import { createFolderedListingResource } from '@/shared/ui/hooks/foldered-resource-listing-helpers';
import type { ActionConfig } from '@/shared/ui/hooks/use-listing-actions';
import useRenameEntityModal from '@/shared/ui/hooks/use-rename-entity-modal';
import { showPromise } from '@/shared/ui/hooks/toast';
import { FolderInput, Pencil, SquarePen } from 'lucide-react';
import { useCallback } from 'react';
import {
    createWhiteboardFolderRow,
    createWhiteboardItemRow,
    getWhiteboardListingDraggableId,
    getWhiteboardListingDroppableId,
    isWhiteboardFolderRow,
    isWhiteboardItemRow
} from '@/modules/whiteboards/utils/listing';
import type { WhiteboardItemRow } from '@/modules/whiteboards/contracts/listing';
import type { Whiteboard } from '@volt/contracts/modules/whiteboards/domain';
import { useNavigate } from 'react-router-dom';
import { TeamAccess, TeamArea } from '@volt/contracts/modules/team/access';
import { readAccess, writeAccess } from '@/modules/team/utils/team/team-access';


export const whiteboardsListingResource = createFolderedListingResource({
    subject: 'Whiteboard',
    singularName: 'whiteboard',
    pluralName: 'whiteboards',
    area: TeamArea.Whiteboard,
    routes: {
        items: whiteboardRoutes.list,
        folders: {
            list: whiteboardRoutes.listFolders,
            get: whiteboardRoutes.getFolder,
            create: whiteboardRoutes.createFolder,
            update: whiteboardRoutes.updateFolder,
            remove: whiteboardRoutes.removeFolder
        }
    },
    includeSearch: false,
    copy: whiteboardCopy
});

const toasts = {
    create: { ...whiteboardsListingResource.toasts.create, copy: whiteboardCopy },
    rename: { ...whiteboardsListingResource.toasts.rename, copy: whiteboardCopy },
    delete: { ...whiteboardsListingResource.toasts.delete, copy: whiteboardCopy }
};

const refreshWhiteboards = () => {
    void invalidate(whiteboardRoutes.list);
};

const useWhiteboardsListing = () => {
    const navigate = useNavigate();
    const { can } = useTeamAccess();
    const canMoveWhiteboards = can(TeamArea.Whiteboard, TeamAccess.Write);
    // Each refreshes the team's whiteboards, the branch above its path.
    const deleteWhiteboard = useMutation(whiteboardRoutes.remove);
    const createWhiteboard = useMutation(whiteboardRoutes.create);
    const updateWhiteboard = useMutation(whiteboardRoutes.update);
    const moveWhiteboard = useMutation(whiteboardRoutes.move);

    // Another member deleting a whiteboard takes it off this list too.
    useSocketEvent(SOCKET_WHITEBOARD_EVENTS.DELETED, refreshWhiteboards);

    const {
        renamingEntity: renamingWhiteboard,
        handleRenameOpen: handleRenameWhiteboardOpen,
        handleRenameClose: handleRenameWhiteboardClose,
        handleRenameSubmit: handleRenameWhiteboardSubmit
    } = useRenameEntityModal({
        modalId: RENAME_WHITEBOARD_MODAL_ID,
        updateEntity: updateWhiteboard.run,
        getUpdateParams: (whiteboard: Whiteboard, title) => ({
            path: { whiteboardId: whiteboard._id },
            body: { title }
        }),
        renameToast: toasts.rename
    });

    const moveWhiteboardToFolder = useCallback((whiteboardId: string, folderId: string | null) => {
        return moveWhiteboard.run({
            path: { whiteboardId },
            body: { folderId }
        });
    }, [moveWhiteboard]);

    const openWhiteboard = useCallback((whiteboard: Whiteboard) => {
        navigate(`/dashboard/whiteboard/${whiteboard._id}`);
    }, [navigate]);

    const getWhiteboardActions = useCallback(({ openMove }: { openMove: (whiteboard: WhiteboardItemRow) => void }): Record<string, ActionConfig<WhiteboardItemRow>> => ({
        open: {
            label: 'Open Whiteboard',
            icon: SquarePen,
            handler: ({ item: whiteboard }) => openWhiteboard(whiteboard),
            requiredAccess: readAccess(TeamArea.Whiteboard)
        },
        rename: {
            label: 'Rename',
            icon: Pencil,
            handler: ({ item: whiteboard }) => {
                handleRenameWhiteboardOpen(whiteboard);
            },
            requiredAccess: writeAccess(TeamArea.Whiteboard)
        },
        move: {
            label: 'Move to Folder',
            icon: FolderInput,
            handler: ({ item: whiteboard }) => {
                openMove(whiteboard);
            },
            requiredAccess: writeAccess(TeamArea.Whiteboard)
        },
        delete: {
            variant: 'danger',
            handler: async ({ item: whiteboard }) => {
                await showPromise(
                    deleteWhiteboard.run({ path: { whiteboardId: whiteboard._id } }),
                    toasts.delete
                );
            },
            confirm: ({ selectedItems }) => whiteboardsListingResource.getDeleteConfirmationMessage(selectedItems),
            requiredAccess: writeAccess(TeamArea.Whiteboard)
        }
    }), [deleteWhiteboard, handleRenameWhiteboardOpen, openWhiteboard]);

    const folderedListing = useFolderedResourceListing({
        ...whiteboardsListingResource.listingOptions,
        mapFolderRow: createWhiteboardFolderRow,
        mapItemRow: createWhiteboardItemRow,
        canMoveItems: canMoveWhiteboards,
        getDraggableId: getWhiteboardListingDraggableId,
        getDroppableId: getWhiteboardListingDroppableId,
        isItemRow: isWhiteboardItemRow,
        isFolderRow: isWhiteboardFolderRow,
        moveItem: moveWhiteboardToFolder,
        getItemActions: getWhiteboardActions,
        onOpenItem: openWhiteboard
    });

    const handleCreate = useCallback(async () => {
        const whiteboard = await showPromise(
            createWhiteboard.run({
                body: {
                    title: 'Untitled Whiteboard',
                    folderId: folderedListing.currentFolderId
                }
            }),
            toasts.create
        );

        openWhiteboard(whiteboard);
    }, [folderedListing.currentFolderId, createWhiteboard, openWhiteboard]);

    return {
        ...folderedListing,
        handleCreate,
        handleRenameWhiteboardClose,
        handleRenameWhiteboardSubmit,
        renamingWhiteboard
    };
};

export default useWhiteboardsListing;
