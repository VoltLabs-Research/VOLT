import type { DocumentListingDragAndDropConfig } from '@/shared/ui/components/DocumentListing/drag-and-drop';
import type { Identifiable } from '@/shared/contracts/entity';
import { closeModal, openModal } from '@/shared/ui/modal/use-modal-store';
import { showPromise } from '@/shared/ui/hooks/toast';
import type { FolderBreadcrumbEntity } from '@/shared/ui/hooks/use-folder-breadcrumbs';
import useFolderedListing from '@/shared/ui/hooks/use-foldered-listing';
import type { UseFolderedListingOptions } from '@/shared/ui/hooks/use-foldered-listing';
import useListingActions from '@/shared/ui/hooks/use-listing-actions';
import type { ActionConfig } from '@/shared/ui/hooks/use-listing-actions';
import type { MenuOption } from '@/shared/contracts/menu';
import type { PromiseToastOptions } from '@/shared/ui/utils/toast-options';
import { FolderOpen, Pencil, Trash2 } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import type { TeamAccessRequirement } from '@/modules/team/utils/team/team-access';
import useTeamAccess from '@/modules/team/hooks/team/use-team-access';


interface FolderedMoveEntity extends Identifiable {
    folder: string | null;
}

interface FolderedItemActionHelpers<TItemRow> {
    openMove: (item: TItemRow) => void;
}

interface FolderedItemMenuPayload<TItemRow> {
    item: TItemRow;
    selectedItems: TItemRow[];
}

interface UseFolderedResourceListingOptions<
    TItem extends Identifiable,
    TFolder extends FolderBreadcrumbEntity,
    TRow extends Identifiable,
    TItemRow extends TItem & TRow & FolderedMoveEntity,
    TFolderRow extends TRow,
    TMoveTarget extends FolderedMoveEntity
> extends UseFolderedListingOptions<TItem, TFolder, TRow> {
    renameFolderModalId: string;
    moveModalId: string;
    canMoveItems: boolean;
    activationDistance: number;
    getDraggableId: DocumentListingDragAndDropConfig<TRow>['getDraggableId'];
    getDroppableId: DocumentListingDragAndDropConfig<TRow>['getDroppableId'];
    isItemRow: (row: TRow) => row is TItemRow;
    isFolderRow: (row: TRow) => row is TFolderRow;
    getMoveTarget: (item: TItem) => TMoveTarget;
    moveItem: (itemId: string, folderId: string | null) => Promise<unknown>;
    getMoveFolderIdFromDroppableId?: (droppableId: string) => string | null | undefined;
    moveToast: PromiseToastOptions<unknown>;
    // What renaming or deleting a folder needs.
    folderAccess: TeamAccessRequirement;
    // Given, the folder menu's Rename hands the folder here to rename in place, and the modal stays shut.
    onRenameFolder?: (folder: TFolderRow) => void;
    getItemActions: (helpers: FolderedItemActionHelpers<TItemRow>) => Record<string, ActionConfig<TItemRow>>;
    mapItemMenuOptions?: (options: MenuOption[], payload: FolderedItemMenuPayload<TItemRow>) => MenuOption[];
    onOpenItem: (item: TItemRow) => void;
}

const useFolderedResourceListing = <
    TItem extends Identifiable,
    TFolder extends FolderBreadcrumbEntity,
    TRow extends Identifiable,
    TItemRow extends TItem & TRow & FolderedMoveEntity,
    TFolderRow extends TRow,
    TMoveTarget extends FolderedMoveEntity
>({
    renameFolderModalId,
    moveModalId,
    canMoveItems,
    activationDistance,
    getDraggableId,
    getDroppableId,
    isItemRow,
    isFolderRow,
    getMoveTarget,
    moveItem,
    getMoveFolderIdFromDroppableId,
    moveToast,
    folderAccess,
    onRenameFolder,
    getItemActions,
    mapItemMenuOptions,
    onOpenItem,
    ...listingOptions
}: UseFolderedResourceListingOptions<TItem, TFolder, TRow, TItemRow, TFolderRow, TMoveTarget>) => {
    const listing = useFolderedListing<TItem, TFolder, TRow>(listingOptions);
    const [movingItem, setMovingItem] = useState<TMoveTarget | null>(null);
    const { can } = useTeamAccess();
    const canManageFolders = can(folderAccess.area, folderAccess.access);

    const handleRenameFolderOpen = useCallback((folder: TFolder) => {
        listing.handleRenameFolderOpen(folder);
        openModal(renameFolderModalId);
    }, [listing, renameFolderModalId]);

    const handleRenameFolderClose = useCallback(() => {
        closeModal(renameFolderModalId);
        listing.handleRenameFolderClose();
    }, [listing, renameFolderModalId]);

    const handleRenameFolderSubmit = useCallback(async (title: string) => {
        await listing.handleRenameFolderSubmit(title);
        closeModal(renameFolderModalId);
    }, [listing, renameFolderModalId]);

    const handleMoveOpen = useCallback((item: TItem) => {
        setMovingItem(getMoveTarget(item));
        openModal(moveModalId);
    }, [getMoveTarget, moveModalId]);

    const handleMoveClose = useCallback(() => {
        closeModal(moveModalId);
        setMovingItem(null);
    }, [moveModalId]);

    const handleMoveSubmit = useCallback(async (folderId: string | null) => {
        if (!movingItem) {
            return;
        }

        await showPromise(
            moveItem(movingItem._id, folderId),
            moveToast
        );
    }, [moveItem, moveToast, movingItem]);

    const handleDragEnd = useCallback(async (
        payload: Parameters<DocumentListingDragAndDropConfig<TRow>['onDragEnd']>[0]
    ) => {
        const { activeItem, overItem } = payload;
        if (!activeItem || !isItemRow(activeItem)) {
            return;
        }

        let targetFolderId: string | null | undefined;
        if (overItem && isFolderRow(overItem)) {
            targetFolderId = overItem._id;
        } else if (payload.overId) {
            targetFolderId = getMoveFolderIdFromDroppableId?.(payload.overId);
        }

        if (targetFolderId === undefined || activeItem.folder === targetFolderId) {
            return;
        }

        await showPromise(
            moveItem(activeItem._id, targetFolderId),
            moveToast
        );
    }, [getMoveFolderIdFromDroppableId, isFolderRow, isItemRow, moveItem, moveToast]);

    const dragAndDrop = useMemo<DocumentListingDragAndDropConfig<TRow> | undefined>(() => {
        if (!canMoveItems) {
            return undefined;
        }

        return {
            activationDistance,
            getDraggableId,
            getDroppableId,
            onDragEnd: handleDragEnd
        };
    }, [activationDistance, canMoveItems, getDraggableId, getDroppableId, handleDragEnd]);

    const { getMenuOptions: getFolderMenuOptions } = useListingActions<TFolderRow>({
        actions: {
            open: {
                label: 'Open Folder',
                icon: FolderOpen,
                handler: ({ item }) => listing.openFolder(item._id)
            },
            rename: {
                label: 'Rename Folder',
                icon: Pencil,
                handler: ({ item }) => onRenameFolder ? onRenameFolder(item) : handleRenameFolderOpen(item as unknown as TFolder),
                requiredAccess: folderAccess
            },
            delete: {
                label: 'Delete Folder',
                icon: Trash2,
                variant: 'danger',
                handler: async ({ item }) => {
                    await listing.handleDeleteFolder(item as unknown as TFolder);
                },
                requiredAccess: folderAccess
            }
        }
    });

    const itemActions = useMemo(() => {
        return getItemActions({ openMove: handleMoveOpen });
    }, [getItemActions, handleMoveOpen]);

    const { getMenuOptions: getItemMenuOptions } = useListingActions<TItemRow>({
        actions: itemActions
    });

    const getMenuOptions = useCallback((item: TRow, selectedItems: TRow[]): MenuOption[] => {
        if (isFolderRow(item)) {
            return getFolderMenuOptions(item, [item]);
        }

        if (!isItemRow(item)) {
            return [];
        }

        const itemSelection = selectedItems.filter(isItemRow);
        const options = getItemMenuOptions(item, itemSelection);

        return mapItemMenuOptions
            ? mapItemMenuOptions(options, {
                item,
                selectedItems: itemSelection
            })
            : options;
    }, [getFolderMenuOptions, getItemMenuOptions, isFolderRow, isItemRow, mapItemMenuOptions]);

    const handleItemClick = useCallback((item: TRow): boolean => {
        if (isFolderRow(item)) {
            listing.openFolder(item._id);
            return true;
        }

        if (!isItemRow(item)) {
            return false;
        }

        onOpenItem(item);
        return true;
    }, [isFolderRow, isItemRow, listing, onOpenItem]);

    return {
        ...listing,
        canManageFolders,
        dragAndDrop,
        getMenuOptions,
        handleItemClick,
        handleMoveClose,
        handleMoveOpen,
        handleMoveSubmit,
        handleRenameFolderClose,
        handleRenameFolderOpen,
        handleRenameFolderSubmit,
        movingItem
    };
};

export default useFolderedResourceListing;
