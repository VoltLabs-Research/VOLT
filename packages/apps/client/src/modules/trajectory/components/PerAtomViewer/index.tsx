import { extractTrajectoryTimesteps } from '@/modules/canvas/utils/selected-timestep-analysis';
import useGetTrajectoryById from '@/modules/trajectory/hooks/trajectory/use-get-trajectory-by-id';
import formatAtomValue from '@/modules/trajectory/utils/format-atom-value';
import useAtomPages from './use-atom-pages';
import DocumentListing from '@/shared/ui/components/DocumentListing';
import { ComboBox, Input, ListBox, cn } from '@heroui/react';
import OptionListBoxItem from '@/shared/ui/components/OptionListBoxItem';
import { COMPACT_FIELD_GROUP, COMPACT_FIELD_GROUP_INPUT } from '@/shared/ui/utils/field-density';
import { applySearchParamUpdates } from '@/shared/ui/hooks/use-search-params';
import { useCallback, useEffect, useMemo } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import AtomTypeBadge from '../AtomTypeBadge';
import type { AtomListingRow } from './use-atom-pages';
import type { ColumnConfig } from '@/shared/ui/components/DocumentListingTable';

// Each page of the listing asks for this many atoms.
const ATOMS_PAGE_LIMIT = 100;

const ID_SKELETON = {
    variant: 'text',
    width: 60
} as const;

const COORDINATE_SKELETON = {
    variant: 'text',
    width: 80
} as const;

interface TimestepOption {
    value: string;
    title: string;
};

const COORDINATE_KEYS = ['x', 'y', 'z'] as const;

const BASE_ATOM_COLUMN_KEYS = new Set<string>(['id', 'type', ...COORDINATE_KEYS]);

const renderAtomTypeBadge = (value: unknown) => {
    if (typeof value !== 'string' && typeof value !== 'number') {
        return <AtomTypeBadge type='-' />;
    }

    return <AtomTypeBadge type={value} />;
};

const renderMono = (value: unknown) => <span className='font-mono'>{String(value)}</span>;

const parseTimestepParam = (value: string | null): number | undefined => {
    if (value === null) {
        return undefined;
    }

    const parsedValue = Number(value);
    if (!Number.isFinite(parsedValue)) {
        return undefined;
    }

    return parsedValue;
};

export default function PerAtomViewer() {
    const { trajectoryId } = useParams();
    const [searchParams, setSearchParams] = useSearchParams();
    const analysisId = searchParams.get('analysisId') ?? undefined;
    const requestedTimestep = parseTimestepParam(searchParams.get('timestep'));

    const { trajectory } = useGetTrajectoryById({
        trajectoryId,
        enabled: Boolean(trajectoryId)
    });
    const availableTimesteps = useMemo(() => extractTrajectoryTimesteps(trajectory), [trajectory]);
    const timestep = useMemo(() => {
        if (requestedTimestep !== undefined && availableTimesteps.includes(requestedTimestep)) {
            return requestedTimestep;
        }

        return availableTimesteps[0];
    }, [availableTimesteps, requestedTimestep]);

    useEffect(() => {
        if (timestep === undefined || searchParams.get('timestep') === String(timestep)) {
            return;
        }

        setSearchParams((prev) => applySearchParamUpdates(prev, { timestep }), { replace: true });
    }, [searchParams, setSearchParams, timestep]);

    const { rows, propertyNames: properties } = useAtomPages({ trajectoryId, analysisId, timestep }, ATOMS_PAGE_LIMIT);

    const timestepOptions = useMemo<TimestepOption[]>(() => {
        return availableTimesteps.map((availableTimestep) => ({
            value: String(availableTimestep),
            title: String(availableTimestep)
        }));
    }, [availableTimesteps]);

    const handleTimestepChange = useCallback((value: string) => {
        const nextTimestep = Number(value);
        if (!Number.isFinite(nextTimestep)) {
            return;
        }

        setSearchParams((prev) => applySearchParamUpdates(prev, { timestep: nextTimestep }));
    }, [setSearchParams]);

    const columns = useMemo<ColumnConfig<AtomListingRow>[]>(() => {
        const baseCols: ColumnConfig<AtomListingRow>[] = [
            {
                key: 'id',
                title: 'ID',
                numeric: true,
                skeleton: ID_SKELETON,
                render: renderMono
            },
            {
                key: 'type',
                title: 'Type',
                skeleton: ID_SKELETON,
                render: renderAtomTypeBadge
            },
            ...COORDINATE_KEYS.map((key): ColumnConfig<AtomListingRow> => ({
                key,
                title: key.toUpperCase(),
                numeric: true,
                skeleton: COORDINATE_SKELETON,
                render: (value: unknown) => renderMono(formatAtomValue(value, 3))
            }))
        ];

        const extraProperties = [...new Set(properties)].filter((prop) => !BASE_ATOM_COLUMN_KEYS.has(prop));
        for (const prop of extraProperties) {
            baseCols.push({
                key: prop,
                title: prop,
                numeric: true,
                skeleton: COORDINATE_SKELETON,
                render: (value: unknown) => renderMono(formatAtomValue(value, 6))
            });
        }

        return baseCols;
    }, [properties]);

    const headerActions = useMemo(() => {
        if (timestep === undefined || !timestepOptions.length) {
            return null;
        }

        return (
            <div className='flex flex-row items-center gap-3'>
                <p className='text-sm text-muted'>Timestep</p>
                <ComboBox
                    className='min-w-0 shrink-0'
                    selectedKey={String(timestep)}
                    onSelectionChange={(key) => {
                        if (key === null) return;

                        handleTimestepChange(String(key));
                    }}
                    aria-label='Select timestep'
                >
                    <ComboBox.InputGroup className={cn(COMPACT_FIELD_GROUP, 'w-28')}>
                        <Input className={COMPACT_FIELD_GROUP_INPUT} placeholder={String(timestep)} />
                        <ComboBox.Trigger />
                    </ComboBox.InputGroup>
                    <ComboBox.Popover>
                        <ListBox>
                            {timestepOptions.map((option) => (
                                <OptionListBoxItem key={option.value} option={option} />
                            ))}
                        </ListBox>
                    </ComboBox.Popover>
                </ComboBox>
            </div>
        );
    }, [handleTimestepChange, timestep, timestepOptions]);

    return (
        <DocumentListing<AtomListingRow>
            name='per-atom'
            rows={rows}
            title={`Per-Atom Properties - Frame ${timestep?.toLocaleString() ?? '-'}`}
            columns={columns}
            headerActions={headerActions}
            emptyMessage='No atoms data found.'
        />
    );
}
