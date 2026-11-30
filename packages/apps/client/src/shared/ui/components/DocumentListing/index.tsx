import DocumentListingGrid from '@/shared/ui/components/DocumentListingGrid';
import DocumentListingHeader from '@/shared/ui/components/DocumentListing/DocumentListingHeader';
import DocumentListingTable, { getColumnKey } from '@/shared/ui/components/DocumentListingTable';
import useDocumentListingPagination from './use-document-listing-pagination';
import type { ListingRows } from './use-listing-pages';
import useListingViewPreferences from '@/shared/ui/components/DocumentListing/use-listing-view-preferences';
import useSocketQueryInvalidation from '@/modules/socket/hooks/use-socket-query-invalidation';
import { copyTextToClipboard } from '@/shared/ui/utils/copy-to-clipboard';
import { describeSortState, getColumnAriaSort, getColumnSortIndicator } from '@/shared/ui/components/DocumentListing/sort-affordances';
import { sortData } from '@/shared/utils/sort';
import { usePrefersReducedMotion } from '@/shared/ui/hooks/use-prefers-reduced-motion';

import { cn } from '@heroui/react';
import { motion } from 'framer-motion';
import { useCallback, useMemo, useRef } from 'react';
import { Copy } from 'lucide-react';
import type { ColumnConfig } from '@/shared/ui/components/DocumentListingTable';
import type { DocumentListingCreateNew, DocumentListingTab } from '@/shared/ui/components/DocumentListing/DocumentListingHeader';
import type { DocumentListingDragAndDropConfig } from '@/shared/ui/components/DocumentListing/drag-and-drop';
import type { Identifiable } from '@/shared/contracts/entity';
import type { MenuOption } from '@/shared/contracts/menu';
import type { MouseEvent, ReactNode } from 'react';
import type { PaginatedResponse } from '@voltstack/voltclient';
import type { PaginationParams } from '@/shared/ui/hooks/use-pagination-params';
import type { QueryKey } from '@tanstack/react-query';

export interface SocketInvalidationConfig {
    event: string;
    queryKeys: QueryKey[];
};

type ViewMode = 'table' | 'grid';

interface DocumentListingViewProps<T extends Identifiable> {
    title: ReactNode;
    description?: ReactNode;
    emptyMessage?: string;
    createNew?: DocumentListingCreateNew;
    headerActions?: ReactNode;
    headerMenuOptions?: MenuOption[];
    columns?: ColumnConfig<T>[];
    getMenuOptions?: (item: T, selectedItems: T[]) => MenuOption[];
    onItemClick?: (item: T, event: MouseEvent) => boolean;
    dragAndDrop?: DocumentListingDragAndDropConfig<T>;
    view?: ViewMode;
    renderGridItem?: (item: T, index: number) => ReactNode;
    renderGridSkeleton?: () => ReactNode;
    gridBeforeContent?: ReactNode;
    gridLeadingContent?: ReactNode;
    gridClassName?: string;
    emptyIcon?: ReactNode;
    emptyTitle?: string;
    emptyButtonText?: string;
    emptyButtonIsLoading?: boolean;
    onEmptyButtonClick?: () => void;
    hideHeader?: boolean;
    hideTabs?: boolean;
    includeCopyDocumentId?: boolean;
    tabs?: DocumentListingTab[];
    defaultTabId?: string;
    onTabChange?: (tabId: string) => void;
    socketInvalidation?: SocketInvalidationConfig[];
};

// A listing on readable-react: the rows come from useListingPages, and `name` keeps its view
// preferences (columns, sort, tab) apart from other listings'.
interface PagedListingSource<T> {
    rows: ListingRows<T>;
    name: string;
    queryKey?: never;
    fetchData?: never;
};

// A listing not yet on readable-react, which pages through a service with react-query.
interface QueryListingSource<T, TContext> {
    rows?: never;
    queryKey: QueryKey;
    fetchData: (params: PaginationParams & TContext) => Promise<PaginatedResponse<T>>;
    transformData?: (data: T[]) => T[];
    context?: TContext;
    defaultLimit?: number;
    enabled?: boolean;
};

type DocumentListingProps<T extends Identifiable, TContext = Record<string, never>> = DocumentListingViewProps<T>
    & (PagedListingSource<T> | QueryListingSource<T, TContext>);

const DEFAULT_TABS: DocumentListingTab[] = [
    {
        id: 'list',
        label: 'List'
    }
];

const NO_INVALIDATION_RULES: SocketInvalidationConfig[] = [];

const COPY_DOCUMENT_ID_LABEL = 'Copy Document ID';

const DocumentListingView = <T extends Identifiable>({
    rows,
    preferencesKey,
    title,
    description,
    columns = [],
    getMenuOptions,
    onItemClick,
    dragAndDrop,
    emptyMessage = 'No data available',
    createNew,
    headerActions,
    headerMenuOptions = [],
    view = 'table',
    renderGridItem,
    renderGridSkeleton,
    gridBeforeContent,
    gridLeadingContent,
    gridClassName = '',
    emptyIcon,
    emptyTitle,
    emptyButtonText,
    emptyButtonIsLoading = false,
    onEmptyButtonClick,
    hideHeader = false,
    hideTabs = false,
    includeCopyDocumentId = true,
    tabs,
    defaultTabId,
    onTabChange,
    socketInvalidation
}: DocumentListingViewProps<T> & { rows: ListingRows<T>; preferencesKey: QueryKey }) => {
    const prefersReducedMotion = usePrefersReducedMotion();
    const scrollContainerRef = useRef<HTMLDivElement>(null);
    const resolvedTabs = tabs?.length ? tabs : DEFAULT_TABS;
    const preferences = useListingViewPreferences({
        queryKey: preferencesKey,
        columns,
        tabIds: resolvedTabs.map((tab) => tab.id),
        defaultTabId,
        onTabChange
    });
    const { sortConfig } = preferences;

    const {
        data,
        isLoading,
        isFetchingMore,
        hasMore,
        error,
        isAccessDenied,
        handleLoadMore,
        refresh
    } = rows;

    useSocketQueryInvalidation(socketInvalidation ?? NO_INVALIDATION_RULES, {
        enabled: Boolean(socketInvalidation?.length)
    });

    const wrappedGetMenuOptions = useCallback((item: T, selectedItems: T[]): MenuOption[] => {
        const menuOptions = getMenuOptions ? getMenuOptions(item, selectedItems) : [];

        if(!includeCopyDocumentId || menuOptions.some((option) => option.label === COPY_DOCUMENT_ID_LABEL)){
            return menuOptions;
        }

        return [
            ...menuOptions,
            {
                label: COPY_DOCUMENT_ID_LABEL,
                icon: Copy,
                onClick: async () => {
                    await copyTextToClipboard(item._id, {
                        successMessage: 'Document ID copied to clipboard',
                        errorMessage: 'Failed to copy document ID'
                    });
                }
            }
        ];
    }, [getMenuOptions, includeCopyDocumentId]);

    const sortedData = useMemo(() => sortData(data, sortConfig), [data, sortConfig]);

    const handleSort = (col: ColumnConfig<T>) => {
        const columnKey = getColumnKey(col);

        if(!col.sortable || !columnKey) return;

        preferences.toggleSort(columnKey);
    };


    const bodyProps = {
        data: sortedData,
        isLoading,
        isFetchingMore,
        hasMore,
        onLoadMore: handleLoadMore,
        getMenuOptions: wrappedGetMenuOptions,
        dragAndDrop,
        emptyMessage,
        emptyButtonText,
        onEmptyButtonClick,
        errorMessage: error,
        isAccessDenied,
        onRetry: refresh,
        retryButtonText: 'Try again'
    };

    const renderContent = () => {
        if(view === 'grid'){
            if(!renderGridItem) return null;

            return (
                <DocumentListingGrid
                    {...bodyProps}
                    renderItem={renderGridItem}
                    renderSkeleton={renderGridSkeleton}
                    emptyIcon={emptyIcon}
                    emptyTitle={emptyTitle}
                    emptyButtonIsLoading={emptyButtonIsLoading}
                    beforeContent={gridBeforeContent}
                    leadingContent={gridLeadingContent}
                    className={gridClassName}
                />
            );
        }

        return (
            <motion.div
                className='flex min-h-0 flex-1 flex-col [overflow-anchor:none]'
                initial={prefersReducedMotion ? false : {
                    opacity: 0,
                    y: 15
                }}
                animate={prefersReducedMotion ? undefined : {
                    opacity: 1,
                    y: 0
                }}
                transition={prefersReducedMotion ? { duration: 0 } : {
                    duration: 0.4,
                    ease: [0.32, 0.72, 0, 1]
                }}
            >
                <DocumentListingTable
                    {...bodyProps}
                    emptyIcon={emptyIcon}
                    emptyTitle={emptyTitle}
                    emptyButtonIsLoading={emptyButtonIsLoading}
                    listingLabel={typeof title === 'string' ? title : undefined}
                    columns={preferences.visibleColumns}
                    onCellClick={handleSort}
                    getCellTitle={(col) => <>{col.title}{getColumnSortIndicator(col, sortConfig)}</>}
                    getAriaSort={(col) => getColumnAriaSort(col, sortConfig)}
                    onItemClick={onItemClick}
                    scrollContainerRef={scrollContainerRef}
                />
            </motion.div>
        );
    };

    // A table listing is the page: the mockup's wide page body, 80rem at most. The grid view sits
    // inside a page of its own and takes no padding here.
    return (
        <div className={cn('flex h-full min-h-0 flex-1 flex-col isolate', view === 'table' && 'mx-auto w-full max-w-7xl px-6 pt-3 pb-8')}>
            <span className='sr-only' aria-live='polite' aria-atomic='true'>
                {describeSortState(columns, sortConfig)}
            </span>
            {!hideHeader && (
                <DocumentListingHeader
                    title={title}
                    description={description}
                    columns={columns}
                    showColumnPicker={view === 'table' && columns.length > 1}
                    headerActions={headerActions}
                    headerMenuOptions={headerMenuOptions}
                    createNew={createNew}
                    tabs={resolvedTabs}
                    hideTabs={hideTabs}
                    preferences={preferences}
                />
            )}

            {renderContent()}
        </div>
    );
};

const QueryDocumentListing = <T extends Identifiable, TContext>({
    queryKey,
    fetchData,
    transformData,
    context,
    defaultLimit = 20,
    enabled = true,
    ...view
}: DocumentListingViewProps<T> & QueryListingSource<T, TContext>) => {
    const rows = useDocumentListingPagination<T, TContext>({
        queryKey,
        fetchData,
        transformData,
        context,
        defaultLimit,
        enabled
    });

    return <DocumentListingView {...view} rows={rows} preferencesKey={queryKey} />;
};

const DocumentListing = <T extends Identifiable, TContext = Record<string, never>>(props: DocumentListingProps<T, TContext>) => {
    if (props.rows) {
        const { rows, name, ...view } = props;
        return <DocumentListingView {...view} rows={rows} preferencesKey={[name]} />;
    }

    return <QueryDocumentListing<T, TContext> {...props} />;
};

export default DocumentListing;
