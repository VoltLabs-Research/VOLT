import { getAtomTypeColor } from '@/shared/rendering/atom-type-colors';

interface AtomTypeBadgeProps {
    type: number | string;
}

// The colour the type's atoms draw in the viewport.
export default function AtomTypeBadge({ type }: AtomTypeBadgeProps) {
    const typeNumber = Number(type);

    return (
        <span className='inline-flex items-center gap-1.5 whitespace-nowrap'>
            <span
                className='size-2.5 shrink-0 rounded-full'
                style={{ backgroundColor: getAtomTypeColor(typeNumber) }}
            />
            {String(type)}
        </span>
    );
}
