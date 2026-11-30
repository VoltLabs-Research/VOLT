import getListingDisplayState from '@/shared/ui/components/DocumentListing/listing-state';
import GridItem from '@/shared/ui/components/DocumentListingGrid/GridItem';
import { ListingAccessDeniedState, ListingEmptyState, ListingErrorState } from '@/shared/ui/components/DocumentListing/ListingStates';
import Scrollable from '@/shared/ui/components/Scrollable';
import useListingDragAndDrop from '@/shared/ui/components/DocumentListing/use-listing-drag-and-drop';
import { useInfiniteScroll } from '@/shared/ui/hooks/use-infinite-scroll';
import { cn } from '@heroui/react';
import { DndContext, DragOverlay, pointerWithin, rectIntersection } from '@dnd-kit/core';
import { GripVertical } from 'lucide-react';
import { useRef, useState } from 'react';
import { getEventCoordinates } from '@dnd-kit/utilities';
import type { CollisionDetection, DragEndEvent, DragStartEvent, Modifier } from '@dnd-kit/core';
import type { DocumentListingDragAndDropConfig } from '@/shared/ui/components/DocumentListing/drag-and-drop';
import type { Identifiable } from '@/shared/contracts/entity';
import type { MenuOption } from '@/shared/contracts/menu';
import type { ReactNode } from 'react';

const DRAG_ACTIVATION_DISTANCE = 8;
const DRAG_CHIP_POINTER_OFFSET = 12;

// The overlay is a small chip where the dragged card was: it would start at the card's corner, far from
// a pointer that grabbed the card anywhere else. It follows the pointer, just below and right of it.
const followPointer: Modifier = ({ activatorEvent, draggingNodeRect, transform }) => {
    const pointer = activatorEvent ? getEventCoordinates(activatorEvent) : null;
    if(!pointer || !draggingNodeRect) return transform;

    return {
        ...transform,
        x: transform.x + pointer.x - draggingNodeRect.left + DRAG_CHIP_POINTER_OFFSET,
        y: transform.y + pointer.y - draggingNodeRect.top + DRAG_CHIP_POINTER_OFFSET
    };
};

const DRAG_OVERLAY_MODIFIERS = [followPointer];

interface DocumentListingGridProps<T extends Identifiable> {
    data: T[];
    isLoading?: boolean;
    isFetchingMore?: boolean;
    hasMore?: boolean;
    onLoadMore?: () => void;
    renderItem: (item: T, index: number) => ReactNode;
    renderSkeleton?: () => ReactNode;
    emptyIcon?: ReactNode;
    emptyTitle?: string;
    emptyMessage?: string;
    emptyButtonText?: string;
    emptyButtonIsLoading?: boolean;
    onEmptyButtonClick?: () => void;
    beforeContent?: ReactNode;
    // Rendered as the grid's first cell, such as a folder being named before it exists.
    // While it is there, the grid shows it instead of its empty state.
    leadingContent?: ReactNode;
    getMenuOptions?: (item: T, selectedItems: T[]) => MenuOption[];
    dragAndDrop?: DocumentListingDragAndDropConfig<T>;
    className?: string;
    errorMessage?: string | null;
    isAccessDenied?: boolean;
    onRetry?: () => void;
    retryButtonText?: string;
};

const collisionDetection: CollisionDetection = (args) => {
    const pointerCollisions = pointerWithin(args);

    return pointerCollisions.length > 0 ? pointerCollisions : rectIntersection(args);
};

const getGridItemTitle = (item: { _id: string }): string => {
    const record = item as Record<string, unknown>;
    const value = record.name ?? record.title;

    return typeof value === 'string' && value.trim().length > 0 ? value : 'Item';
};

const DocumentListingGrid = <T extends Identifiable,>({
    data,
    isLoading = false,
    isFetchingMore = false,
    hasMore = false,
    onLoadMore,
    renderItem,
    renderSkeleton,
    emptyIcon,
    emptyTitle = 'No items to show',
    emptyMessage = 'Nothing to display here.',
    emptyButtonText,
    emptyButtonIsLoading = false,
    onEmptyButtonClick,
    beforeContent,
    leadingContent,
    getMenuOptions,
    dragAndDrop,
    className = '',
    errorMessage,
    isAccessDenied = false,
    onRetry,
    retryButtonText
}: DocumentListingGridProps<T>) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const suppressNextClickRef = useRef(false);
    const [activeDragId, setActiveDragId] = useState<string | null>(null);
    const {
        sensors,
        draggableIdByItemId,
        droppableIdByItemId,
        getDraggableItem,
        dispatchDragEnd
    } = useListingDragAndDrop(data, dragAndDrop, DRAG_ACTIVATION_DISTANCE);
    const { sentinelRef } = useInfiniteScroll({
        rootRef: containerRef,
        hasMore,
        isFetchingMore,
        onLoadMore
    });

    const {
        isInitialLoading,
        shouldShowContent,
        shouldShowEmptyState,
        shouldShowErrorState,
        shouldShowAccessDeniedState
    } = getListingDisplayState({
        dataLength: data.length,
        isLoading,
        errorMessage,
        isAccessDenied
    });

    const shouldShowLeadingContent = Boolean(leadingContent) && !isInitialLoading && !shouldShowErrorState && !shouldShowAccessDeniedState;
    const shouldShowEmpty = shouldShowEmptyState && !shouldShowLeadingContent;

    const activeDragItem = activeDragId ? getDraggableItem(activeDragId) : null;
    const showDragAffordance = dragAndDrop?.showDragAffordance ?? true;

    const handleDragStart = (event: DragStartEvent) => {
        suppressNextClickRef.current = true;
        setActiveDragId(String(event.active.id));
    };

    const handleDragCancel = () => {
        suppressNextClickRef.current = true;
        setActiveDragId(null);
    };

    const handleDragEnd = async (event: DragEndEvent) => {
        suppressNextClickRef.current = true;
        setActiveDragId(null);

        await dispatchDragEnd(event);

        window.setTimeout(() => {
            suppressNextClickRef.current = false;
        }, 0);
    };

    const grid = (
        <Scrollable ref={containerRef} className={cn('grid flex-1 auto-rows-auto grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-4 max-md:grid-cols-1 max-md:p-4', shouldShowEmpty || shouldShowAccessDeniedState ? 'grid-rows-1' : 'content-start', className)}>
            {isInitialLoading && renderSkeleton?.()}

            {shouldShowEmpty && (
                <div className='col-span-full flex min-h-0 flex-col'>
                    <ListingEmptyState
                        icon={emptyIcon}
                        title={emptyTitle}
                        description={emptyMessage}
                        actionLabel={emptyButtonText}
                        isActionPending={emptyButtonIsLoading}
                        onAction={onEmptyButtonClick}
                    />
                </div>
            )}

            {shouldShowErrorState && (
                <div className='col-span-full'>
                    <ListingErrorState
                        title="Couldn't load these items"
                        description={errorMessage ?? 'Try again in a moment.'}
                        retryLabel={retryButtonText}
                        isRetrying={isLoading}
                        onRetry={onRetry}
                    />
                </div>
            )}

            {shouldShowAccessDeniedState && (
                <div className='col-span-full flex min-h-0 flex-col'>
                    <ListingAccessDeniedState description={errorMessage ?? "You don't have permission to view these items."} />
                </div>
            )}

            {shouldShowLeadingContent && leadingContent}

            {shouldShowContent && data.map((item, index) => (
                <GridItem
                    key={item._id}
                    item={item}
                    index={index}
                    renderItem={renderItem}
                    getMenuOptions={getMenuOptions}
                    isDragAndDropEnabled={Boolean(dragAndDrop)}
                    draggableId={draggableIdByItemId.get(item._id) ?? null}
                    droppableId={droppableIdByItemId.get(item._id) ?? null}
                    showDragAffordance={showDragAffordance}
                    suppressNextClickRef={suppressNextClickRef}
                />
            ))}

            {isFetchingMore && renderSkeleton?.()}

            <div ref={sentinelRef} className='col-span-full h-px' aria-hidden='true' />
        </Scrollable>
    );

    const gridContent = (
        <>
            {beforeContent}
            {grid}
        </>
    );

    if(!dragAndDrop) return gridContent;

    return (
        // dnd-kit's hidden live region would sit inside the masked scroller, which Chromium 130 paints black.
        <DndContext
            accessibility={{ container: document.body }}
            sensors={sensors}
            collisionDetection={collisionDetection}
            onDragStart={handleDragStart}
            onDragCancel={handleDragCancel}
            onDragEnd={handleDragEnd}
        >
            {gridContent}
            <DragOverlay modifiers={DRAG_OVERLAY_MODIFIERS}>
                {activeDragItem ? (
                    <div className='glass-surface inline-flex min-w-60 max-w-88 items-center gap-3 rounded-2xl bg-overlay px-4 py-3.5 text-foreground shadow-overlay'>
                        {showDragAffordance ? (
                            <span className='inline-flex size-8 items-center justify-center rounded-full text-foreground'>
                                <GripVertical size={16} strokeWidth={1.8} />
                            </span>
                        ) : null}
                        <span className='flex min-w-0 flex-col'>
                            <span className='max-w-[16rem] overflow-hidden text-ellipsis whitespace-nowrap text-base font-medium text-foreground'>
                                {getGridItemTitle(activeDragItem)}
                            </span>
                        </span>
                    </div>
                ) : null}
            </DragOverlay>
        </DndContext>
    );
};

export default DocumentListingGrid;
