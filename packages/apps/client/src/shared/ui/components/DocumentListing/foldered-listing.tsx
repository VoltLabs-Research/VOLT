import useDashboardHeaderContent from '@/modules/dashboard/hooks/use-dashboard-header-content';
import DocumentListing from '@/shared/ui/components/DocumentListing';
import FolderNameModal from '@/shared/ui/components/FolderNameModal';
import MoveToFolderModal from '@/shared/ui/components/MoveToFolderModal';
import type { DocumentListingDragAndDropConfig } from '@/shared/ui/components/DocumentListing/drag-and-drop';
import { dateColumn, userColumn } from '@/shared/ui/utils/column-presets';
import { useMemo } from 'react';
import type { ColumnConfig } from '@/shared/ui/components/DocumentListingTable';
import type { MenuOption } from '@/shared/contracts/menu';
import type {
    FolderBreadcrumbEntity,
    FolderBreadcrumbItem
} from '@/shared/ui/hooks/use-folder-breadcrumbs';
import type { FolderedListingResource } from '@/shared/ui/hooks/foldered-resource-listing-helpers';
import type { ListingRows } from '@/shared/ui/components/DocumentListing/use-listing-pages';
import type { MouseEvent, ReactNode } from 'react';

interface FolderedListingRow {
    _id: string;
    name?: string | null;
    title?: string | null;
    folder?: string | null;
};

interface FolderedListingTitleOptions<TRow> {
    key?: string;
    title?: string;
    isFolder: (row: TRow) => boolean;
    resolveTitle: (row: TRow) => string;
    skeletonWidth: number;
    getAriaLabel?: (row: TRow) => string | undefined;
    showTitleAttribute?: boolean;
};

interface FolderedListingState<TRow extends { _id: string }> {
    rows: ListingRows<TRow>;
    getMenuOptions: (item: TRow, selectedItems: TRow[]) => MenuOption[];
    handleItemClick: (item: TRow, event: MouseEvent) => boolean;
    dragAndDrop?: DocumentListingDragAndDropConfig<TRow>;
    handleCreate: () => void;
};

interface FolderedDocumentListingProps<TRow extends { _id: string }> {
    // Keeps the listing's view preferences apart from other listings'.
    name: string;
    title: ReactNode;
    description?: ReactNode;
    columns: ColumnConfig<TRow>[];
    listing: FolderedListingState<TRow>;
    createButtonTitle?: string;
    headerActions: ReactNode;
    headerMenuOptions: MenuOption[];
    emptyMessage?: string;
    emptyTitle?: string;
    emptyIcon?: ReactNode;
    emptyButtonText?: string;
    emptyButtonIsLoading?: boolean;
    onEmptyButtonClick?: () => void;
};

interface FolderedListingModalsListing<TFolder extends FolderBreadcrumbEntity> {
    handleCreateFolder: (folderName: string) => Promise<void>;
    renamingFolder: TFolder | null;
    handleRenameFolderSubmit: (folderName: string) => Promise<void>;
    handleRenameFolderClose: () => void;
    movingItem: FolderedListingRow | null;
    listMoveFolders: (parentId: string | null) => Promise<TFolder[]>;
    getMoveFolder: (folderId: string) => Promise<TFolder>;
    handleMoveSubmit: (folderId: string | null) => Promise<void>;
    handleMoveClose: () => void;
}

interface FolderedListingModalsProps<TFolder extends FolderBreadcrumbEntity> {
    resource: FolderedListingResource;
    listing: FolderedListingModalsListing<TFolder>;
}

export const createFolderedTitleColumn = <TRow,>({
    key = 'title',
    title = 'Title',
    isFolder,
    resolveTitle,
    skeletonWidth,
    getAriaLabel,
    showTitleAttribute = false
}: FolderedListingTitleOptions<TRow>): ColumnConfig<TRow> => {
    const render: NonNullable<ColumnConfig<TRow>['render']> = (value, row) => {
        const resolvedTitle = typeof value === 'string' && value.trim().length > 0
            ? value
            : resolveTitle(row);

        // A folder row says so in its secondary line, as the mockup's subtitles do, never with an icon.
        return (
            <div className='flex min-w-0 flex-col gap-0.5' aria-label={getAriaLabel?.(row)}>
                <span className='truncate font-medium text-foreground' title={showTitleAttribute ? resolvedTitle : undefined}>
                    {resolvedTitle}
                </span>
                {isFolder(row) && (
                    <span className='text-xs text-muted'>Folder</span>
                )}
            </div>
        );
    };

    return {
        key,
        title,
        sortable: true,
        render,
        skeleton: {
            variant: 'text',
            width: skeletonWidth
        }
    };
};

export const createFolderedListingColumns = <TRow,>(options: FolderedListingTitleOptions<TRow>): ColumnConfig<TRow>[] => {
    return [
        createFolderedTitleColumn(options),
        userColumn<TRow>('lastEditedBy', 'Last Edited By', { isFolder: options.isFolder }),
        dateColumn<TRow>('updatedAt', 'Updated At', {
            width: 110,
            withTitle: true
        })
    ];
};

export const useFolderedListingDashboardBreadcrumb = (
    breadcrumbs: FolderBreadcrumbItem[],
    navigateToFolder: (folderId: string | null) => void
) => {
    const globalSearchBreadcrumb = useMemo(() => ({
        items: breadcrumbs,
        onNavigate: navigateToFolder
    }), [breadcrumbs, navigateToFolder]);

    useDashboardHeaderContent({
        globalSearchBreadcrumb
    });
};

export const FolderedDocumentListing = <TRow extends { _id: string }>({
    name,
    title,
    description,
    columns,
    listing,
    createButtonTitle,
    headerActions,
    headerMenuOptions,
    emptyMessage,
    emptyTitle,
    emptyIcon,
    emptyButtonText,
    emptyButtonIsLoading,
    onEmptyButtonClick
}: FolderedDocumentListingProps<TRow>) => (
    <DocumentListing<TRow>
        name={name}
        rows={listing.rows}
        title={title}
        description={description}
        columns={columns}
        getMenuOptions={listing.getMenuOptions}
        onItemClick={listing.handleItemClick}
        dragAndDrop={listing.dragAndDrop}
        createNew={createButtonTitle ? {
            buttonTitle: createButtonTitle,
            onCreate: listing.handleCreate
        } : undefined}
        headerActions={headerActions}
        headerMenuOptions={headerMenuOptions}
        emptyMessage={emptyMessage}
        emptyTitle={emptyTitle}
        emptyIcon={emptyIcon}
        emptyButtonText={emptyButtonText}
        emptyButtonIsLoading={emptyButtonIsLoading}
        onEmptyButtonClick={onEmptyButtonClick}
    />
);

export const FolderedListingModals = <TFolder extends FolderBreadcrumbEntity>({
    resource: { modalIds, copy },
    listing
}: FolderedListingModalsProps<TFolder>): ReactNode => (
    <>
        <FolderNameModal
            id={modalIds.newFolder}
            title={copy.newFolderTitle}
            description={copy.newFolderDescription}
            onSubmit={listing.handleCreateFolder}
        />
        <FolderNameModal
            id={modalIds.renameFolder}
            title={copy.renameFolderTitle}
            description={copy.renameFolderDescription}
            initialName={listing.renamingFolder?.title ?? null}
            onSubmit={listing.handleRenameFolderSubmit}
            onClose={listing.handleRenameFolderClose}
        />
        <MoveToFolderModal
            id={modalIds.move}
            itemId={listing.movingItem?._id ?? null}
            itemName={listing.movingItem?.title ?? listing.movingItem?.name ?? null}
            itemLabel={copy.itemLabel}
            sourceFolderId={listing.movingItem?.folder ?? null}
            listFolders={listing.listMoveFolders}
            getFolder={listing.getMoveFolder}
            onSubmit={listing.handleMoveSubmit}
            onClose={listing.handleMoveClose}
        />
    </>
);
