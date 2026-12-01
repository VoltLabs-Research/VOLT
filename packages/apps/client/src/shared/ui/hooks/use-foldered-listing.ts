import { isAccessDeniedError, resolveErrorTitle } from '@/shared/errors/core/report-error';
import type { ListingRows } from '@/shared/ui/components/DocumentListing/use-listing-pages';
import type { FolderBreadcrumbEntity } from '@/shared/ui/hooks/use-folder-breadcrumbs';
import type { FolderedListingRoutes } from '@/shared/ui/hooks/foldered-resource-listing-helpers';
import useFolderBreadcrumbs from '@/shared/ui/hooks/use-folder-breadcrumbs';
import useFolderSearchParam from '@/shared/ui/hooks/use-folder-search-param';
import useListingSearch from '@/shared/ui/hooks/use-listing-search';
import { confirm, ConfirmActionTone } from '@/shared/ui/hooks/use-confirm';
import { showPromise } from '@/shared/ui/hooks/toast';
import type { PromiseToastOptions } from '@/shared/ui/utils/toast-options';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { usePages } from '@pollium/readable-react/query/usePages';
import { fetchQuery, useQuery } from '@pollium/readable-react/query/useQuery';
import type { ErrorCopy } from '@pollium/readable-react/errors/copy';
import { useCallback, useMemo, useState } from 'react';

interface DeleteFolderConfirmConfig {
    title: string;
    description: string;
    confirmText?: string;
    cancelText?: string;
};

interface FolderedListingBreadcrumb {
    id: string | null;
    title: string;
};

export interface UseFolderedListingOptions<TItem, TFolder extends FolderBreadcrumbEntity, TRow extends { _id: string }> {
    routes: FolderedListingRoutes<TItem, TFolder>;
    includeSearch: boolean;
    copy?: ErrorCopy;
    // How many items each page asks for; the folder's subfolders come in one answer, ahead of them.
    limit?: number;
    mapFolderRow: (folder: TFolder) => TRow;
    mapItemRow: (item: TItem) => TRow;
    filterFolders?: (folders: TFolder[], search: string) => TFolder[];
    onFetchErrorTitle: string;
    invalidFolderMessage: string;
    createFolderToast: PromiseToastOptions<unknown>;
    renameFolderToast: PromiseToastOptions<unknown>;
    deleteFolderToast: PromiseToastOptions<unknown>;
    getDeleteFolderConfirm: (folder: TFolder) => DeleteFolderConfirmConfig;
};

interface UseFolderedListingReturn<TFolder extends FolderBreadcrumbEntity, TRow extends { _id: string }> {
    breadcrumbs: FolderedListingBreadcrumb[];
    currentFolder: TFolder | null;
    currentFolderId: string | null;
    rows: ListingRows<TRow>;
    getMoveFolder: (folderId: string) => Promise<TFolder>;
    goToRoot: () => void;
    handleCreateFolder: (title: string) => Promise<void>;
    handleDeleteCurrentFolder: (() => Promise<void>) | null;
    handleDeleteFolder: (folder: TFolder) => Promise<void>;
    handleRenameFolderClose: () => void;
    handleRenameFolderOpen: (folder: TFolder) => void;
    handleRenameFolderSubmit: (title: string) => Promise<void>;
    isInsideFolder: boolean;
    listMoveFolders: (folderId: string | null) => Promise<TFolder[]>;
    navigateToFolder: (folderId: string | null) => void;
    openFolder: (folderId: string) => void;
    renameFolder: (folderId: string, title: string) => Promise<void>;
    renamingFolder: TFolder | null;
};

const DEFAULT_LIMIT = 20;
// A folder holds few subfolders; they all come in one answer.
const FOLDER_LIST_LIMIT = 500;
const ROOT_FOLDER_ID = 'root';
// A 5xx or a dropped network is worth asking again; a 4xx answers the same every time.
const RETRIES = 3;

const folderListQuery = (parentId: string | null) => ({
    limit: FOLDER_LIST_LIMIT,
    ...(parentId ? { parentId } : {})
});

/**
 * A listing of one folder: its subfolders first, then its items a page at a time, read from the
 * resource's contract routes. The folder is the URL's `?folder=`; the folder actions refresh what
 * they change through their mutations' paths.
 */
const useFolderedListing = <
    TItem extends { _id: string },
    TFolder extends FolderBreadcrumbEntity,
    TRow extends { _id: string }
>({
    routes,
    includeSearch,
    copy,
    limit = DEFAULT_LIMIT,
    mapFolderRow,
    mapItemRow,
    filterFolders,
    onFetchErrorTitle,
    invalidFolderMessage,
    createFolderToast,
    renameFolderToast,
    deleteFolderToast,
    getDeleteFolderConfirm
}: UseFolderedListingOptions<TItem, TFolder, TRow>): UseFolderedListingReturn<TFolder, TRow> => {
    const { currentFolderId, isInsideFolder, openFolder, goToRoot } = useFolderSearchParam();
    const search = useListingSearch().search.trim();
    const [renamingFolder, setRenamingFolder] = useState<TFolder | null>(null);
    // The path is read again after a folder on it is renamed or deleted.
    const [folderRefreshKey, setFolderRefreshKey] = useState(0);

    const folders = useQuery(routes.folders.list, { query: folderListQuery(currentFolderId) }, { retry: RETRIES });
    const items = usePages(routes.items, {
        query: {
            folderId: currentFolderId ?? ROOT_FOLDER_ID,
            ...(includeSearch && search ? { search } : {})
        }
    }, { limit, retry: RETRIES });

    const createFolder = useMutation(routes.folders.create);
    const updateFolder = useMutation(routes.folders.update);
    // A folder goes with everything inside it.
    const deleteFolder = useMutation(routes.folders.remove, { invalidates: [routes.items] });

    const getFolder = useCallback((folderId: string) => fetchQuery(routes.folders.get, { path: { folderId } }), [routes]);

    const { breadcrumbs, currentFolder } = useFolderBreadcrumbs<TFolder>({
        currentFolderId,
        getFolder,
        onInvalidFolder: goToRoot,
        refreshKey: folderRefreshKey,
        invalidFolderMessage
    });

    // A row created or removed while the list is read moves the rest across pages; one row seen on
    // two pages shows once.
    const data = useMemo(() => {
        const subfolders = folders.data?.items ?? [];
        const shownFolders = filterFolders ? filterFolders(subfolders, search) : subfolders;
        const seen = new Set<string>();
        const shownItems = items.items.filter((item) => !seen.has(item._id) && Boolean(seen.add(item._id)));
        return [...shownFolders.map(mapFolderRow), ...shownItems.map(mapItemRow)];
    }, [filterFolders, folders.data, items.items, mapFolderRow, mapItemRow, search]);

    const error = items.error ?? folders.error;
    const { reload: reloadItems, loadMore } = items;
    const { reload: reloadFolders } = folders;
    const refresh = useCallback(() => {
        reloadItems();
        reloadFolders();
    }, [reloadFolders, reloadItems]);

    const rows = useMemo<ListingRows<TRow>>(() => ({
        data,
        isLoading: items.loading || (folders.loading && folders.data === null),
        isFetchingMore: items.loadingMore,
        hasMore: items.hasMore,
        error: error ? resolveErrorTitle(error, onFetchErrorTitle, copy) : null,
        isAccessDenied: isAccessDeniedError(error),
        handleLoadMore: loadMore,
        refresh
    }), [copy, data, error, folders.data, folders.loading, items.hasMore, items.loading, items.loadingMore, loadMore, onFetchErrorTitle, refresh]);

    const handleCreateFolder = useCallback(async (title: string) => {
        await showPromise(
            createFolder.run({ body: { title, parentId: currentFolderId } }),
            { ...createFolderToast, copy }
        );
    }, [copy, createFolder, createFolderToast, currentFolderId]);

    const handleRenameFolderOpen = useCallback((folder: TFolder) => {
        setRenamingFolder(folder);
    }, []);

    const handleRenameFolderClose = useCallback(() => {
        setRenamingFolder(null);
    }, []);

    const renameFolder = useCallback(async (folderId: string, title: string) => {
        await showPromise(
            updateFolder.run({ path: { folderId }, body: { title } }),
            { ...renameFolderToast, copy }
        );

        setFolderRefreshKey((previousValue) => previousValue + 1);
    }, [copy, renameFolderToast, updateFolder]);

    const handleRenameFolderSubmit = useCallback(async (title: string) => {
        if (!renamingFolder) {
            return;
        }

        await renameFolder(renamingFolder._id, title);
        handleRenameFolderClose();
    }, [handleRenameFolderClose, renameFolder, renamingFolder]);

    const handleDeleteFolder = useCallback(async (folder: TFolder) => {
        const confirmConfig = getDeleteFolderConfirm(folder);

        const isConfirmed = await confirm({
            title: confirmConfig.title,
            description: confirmConfig.description,
            confirmText: confirmConfig.confirmText ?? 'Delete Folder',
            cancelText: confirmConfig.cancelText ?? 'Cancel',
            tone: ConfirmActionTone.Danger
        });

        if (!isConfirmed) {
            return;
        }

        await showPromise(deleteFolder.run({ path: { folderId: folder._id } }), { ...deleteFolderToast, copy });
        setFolderRefreshKey((previousValue) => previousValue + 1);

        if (currentFolderId === folder._id) {
            if (folder.parent) {
                openFolder(folder.parent);
                return;
            }

            goToRoot();
        }
    }, [copy, currentFolderId, deleteFolder, deleteFolderToast, getDeleteFolderConfirm, goToRoot, openFolder]);

    const listMoveFolders = useCallback(async (folderId: string | null) => {
        const page = await fetchQuery(routes.folders.list, { query: folderListQuery(folderId) });
        return page.items;
    }, [routes]);

    const navigateToFolder = useCallback((folderId: string | null) => {
        if (folderId) {
            openFolder(folderId);
            return;
        }

        goToRoot();
    }, [goToRoot, openFolder]);

    return {
        breadcrumbs,
        currentFolder,
        currentFolderId,
        rows,
        getMoveFolder: getFolder,
        goToRoot,
        handleCreateFolder,
        handleDeleteCurrentFolder: currentFolder ? () => handleDeleteFolder(currentFolder) : null,
        handleDeleteFolder,
        handleRenameFolderClose,
        handleRenameFolderOpen,
        handleRenameFolderSubmit,
        isInsideFolder,
        listMoveFolders,
        navigateToFolder,
        openFolder,
        renameFolder,
        renamingFolder
    };
};

export default useFolderedListing;
