import type { FolderBreadcrumbEntity } from '@/shared/ui/hooks/use-folder-breadcrumbs';
import { createCrudToastOptions } from '@/shared/ui/utils/toast-options';
import { createListingDeleteConfirmation } from '@/shared/ui/utils/listing-messages';
import type { ErrorCopy } from '@pollium/readable-react/errors/copy';
import type { PageOf } from '@pollium/readable-contracts/http';
import type { Endpoint } from '@pollium/readable-contracts/routing';
import type { TeamArea } from '@volt/contracts/modules/team/access';
import { writeAccess } from '@/modules/team/utils/team/team-access';

export interface FolderCreateInput {
    title: string;
    parentId?: string | null;
}

export interface FolderUpdateInput {
    title: string;
}

/** A resource's folder routes, as its contract writes them; each is team-scoped. */
export interface FolderRoutes<TFolder> {
    list: Endpoint<never, PageOf<TFolder>>;
    get: Endpoint<never, TFolder>;
    create: Endpoint<FolderCreateInput, TFolder>;
    update: Endpoint<FolderUpdateInput, TFolder>;
    remove: Endpoint<never, void>;
}

/** What a foldered listing reads: a page of items in one folder, and that folder's subfolders. */
export interface FolderedListingRoutes<TItem, TFolder> {
    items: Endpoint<never, PageOf<TItem>>;
    folders: FolderRoutes<TFolder>;
}

interface FolderDeleteConfirmOptions<TFolder extends FolderBreadcrumbEntity> {
    pluralName: string;
    singularName: string;
    getFolderTitle?: (folder: TFolder) => string;
}

const FOLDER_RESOURCE_TOASTS = {
    create: createCrudToastOptions({
        action: 'Creating',
        subject: 'Folder'
    }),
    rename: createCrudToastOptions({
        action: 'Renaming',
        subject: 'Folder'
    }),
    delete: createCrudToastOptions({
        action: 'Deleting',
        subject: 'Folder'
    })
};

const createFolderResourceDeleteConfirm = <TFolder extends FolderBreadcrumbEntity>({
    pluralName,
    singularName,
    getFolderTitle = (folder) => folder.title
}: FolderDeleteConfirmOptions<TFolder>) => (folder: TFolder) => ({
    title: `Delete "${getFolderTitle(folder)}"? Nested folders and all ${pluralName} inside them will be deleted recursively.`,
    description: `This permanently deletes the folder tree and every ${singularName} contained in it.`
});

interface FolderedMoveTargetSource {
    _id: string;
    folder?: string | null;
    title?: string | null;
    name?: string | null;
}

interface FolderedMoveTarget {
    _id: string;
    folder: string | null;
    title?: string | null;
    name?: string | null;
}

const pickFolderedMoveTarget = (item: FolderedMoveTargetSource): FolderedMoveTarget => ({
    _id: item._id,
    folder: item.folder ?? null,
    title: item.title,
    name: item.name
});

interface FolderedListingResourceCopy {
    itemLabel: string;
    newFolderTitle: string;
    newFolderDescription: string;
    renameFolderTitle: string;
    renameFolderDescription: string;
}

interface FolderedListingModalIds {
    newFolder: string;
    renameFolder: string;
    move: string;
}

interface CreateFolderedListingResourceOptions<TItem, TFolder> {
    routes: FolderedListingRoutes<TItem, TFolder>;
    // Whether the items endpoint takes the listing's search.
    includeSearch?: boolean;
    // The domain's error copy, from copyFor() over its error table.
    copy?: ErrorCopy;
    subject: string;
    singularName: string;
    pluralName: string;
    area: TeamArea;
    folderLabel?: string;
    folderTitle?: string;
    pluralLabel?: string;
    folderModalNoun?: string;
    moveModalNoun?: string;
    untitledItemLabel?: string;
    getItemTitle?: (item: TItem) => string | null | undefined;
}

export const createFolderedListingResource = <TItem, TFolder extends FolderBreadcrumbEntity>({
    routes,
    includeSearch = true,
    copy: errorCopy,
    subject,
    singularName,
    pluralName,
    area,
    folderLabel = singularName,
    folderTitle = subject,
    pluralLabel = pluralName,
    folderModalNoun = singularName,
    moveModalNoun = singularName,
    untitledItemLabel = `Untitled ${subject}`,
    getItemTitle
}: CreateFolderedListingResourceOptions<TItem, TFolder>) => {
    const modalIds: FolderedListingModalIds = {
        newFolder: `new-${folderModalNoun}-folder-modal`,
        renameFolder: `rename-${folderModalNoun}-folder-modal`,
        move: `move-${moveModalNoun}-modal`
    };

    const toasts = {
        create: createCrudToastOptions({
            action: 'Creating',
            subject
        }),
        rename: createCrudToastOptions({
            action: 'Renaming',
            subject
        }),
        delete: createCrudToastOptions({
            action: 'Deleting',
            subject
        }),
        move: createCrudToastOptions({
            action: 'Moving',
            subject
        })
    };

    const copy: FolderedListingResourceCopy = {
        itemLabel: subject,
        newFolderTitle: `New ${folderTitle} Folder`,
        newFolderDescription: `Create a folder in the current ${pluralLabel} location.`,
        renameFolderTitle: `Rename ${folderTitle} Folder`,
        renameFolderDescription: `Update the current ${folderLabel} folder name.`
    };

    const listingOptions = {
        routes,
        includeSearch,
        copy: errorCopy,
        onFetchErrorTitle: `Failed to fetch ${pluralLabel}`,
        invalidFolderMessage: `This ${folderLabel} folder no longer exists. Showing Root instead.`,
        createFolderToast: FOLDER_RESOURCE_TOASTS.create,
        renameFolderToast: FOLDER_RESOURCE_TOASTS.rename,
        deleteFolderToast: FOLDER_RESOURCE_TOASTS.delete,
        getDeleteFolderConfirm: createFolderResourceDeleteConfirm<TFolder>({
            pluralName,
            singularName
        }),
        renameFolderModalId: modalIds.renameFolder,
        moveModalId: modalIds.move,
        moveToast: toasts.move,
        folderAccess: writeAccess(area),
        getMoveTarget: pickFolderedMoveTarget,
        activationDistance: 6
    };

    return {
        subject,
        modalIds,
        toasts,
        copy,
        listingOptions,
        getDeleteConfirmationMessage: createListingDeleteConfirmation<TItem>({
            singularName,
            pluralName,
            untitledLabel: untitledItemLabel,
            getTitle: getItemTitle
        })
    };
};

export type FolderedListingResource = Pick<
    ReturnType<typeof createFolderedListingResource>,
    'modalIds' | 'copy'
>;
