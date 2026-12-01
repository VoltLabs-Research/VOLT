import EditableTrajectoryName from '../EditableTrajectoryName';
import { cn } from '@heroui/react';
import { useNow } from '@/shared/ui/hooks/use-now';
import { formatDistanceStrict } from 'date-fns';

interface SimulationCardFooterProps {
    trajectoryId: string;
    name: string;
    updatedAt: string;
    atoms?: number;
    framesCount: number;
    isProcessing: boolean;
    processingMessage?: string;
    readOnly?: boolean;
    onOpen?: () => void;
    isRenaming: boolean;
    onRenamingChange: (isRenaming: boolean) => void;
}

const buildCaption = (updatedAt: string, atoms: number | undefined, framesCount: number, now: number): string => {
    const parts = [`Edited ${formatDistanceStrict(new Date(updatedAt), now, { addSuffix: true })}`];

    if (atoms) {
        parts.push(`${atoms.toLocaleString()} atoms`);
    }

    if (framesCount) {
        parts.push(`${framesCount.toLocaleString()} ${framesCount === 1 ? 'frame' : 'frames'}`);
    }

    return parts.join(' · ');
};

// The title and caption at the foot of the card, over its preview.
export default function SimulationCardFooter({
    trajectoryId,
    name,
    updatedAt,
    atoms,
    framesCount,
    isProcessing,
    processingMessage,
    readOnly = false,
    onOpen,
    isRenaming,
    onRenamingChange
}: SimulationCardFooterProps) {
    const now = useNow();
    const caption = isProcessing ? processingMessage : buildCaption(updatedAt, atoms, framesCount, now);

    return (
        <div className='absolute inset-x-0 bottom-0 flex min-w-0 flex-col gap-1 px-4 py-3.5'>
            <EditableTrajectoryName
                trajectoryId={trajectoryId}
                name={name}
                className={cn(
                    'line-clamp-2 w-fit max-w-full rounded-lg bg-transparent text-base font-medium leading-snug text-foreground',
                    !readOnly && 'hover:bg-foreground/6 focus-visible:bg-foreground/6'
                )}
                onSingleClick={onOpen}
                readOnly={readOnly}
                editing={isRenaming}
                onEditingChange={onRenamingChange}
            />
            <p className={cn('truncate text-sm text-muted', isProcessing && 'animate-pulse')} title={caption}>
                {caption}
            </p>
        </div>
    );
}
