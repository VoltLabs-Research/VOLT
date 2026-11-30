import { useMemo } from 'react';
import { useEditorStore } from '@/modules/canvas/store/editor';
import PluginCompactTable, { type PluginTableColumnConfig } from '@/modules/plugin/components/listing/PluginCompactTable';
import { getCategoricalColorByIndex } from '@/shared/ui/utils/categorical-palette';
import { useCanvasAtomPages } from '@/modules/trajectory/components/PerAtomViewer/use-atom-pages';
import formatAtomValue from '@/modules/trajectory/utils/format-atom-value';

interface PluginAtomsTableProps {
    trajectoryId: string;
    analysisId?: string;
}

const getTypeColor = (type?: number): string => {
    if(type === undefined) return 'var(--muted)';

    return getCategoricalColorByIndex(type);
};

const ATOMS_PAGE_SIZE = 100;

const BASE_ATOM_COLUMNS: PluginTableColumnConfig[] = [
    {
        key: 'id',
        title: 'ID',
        width: 80
    },
    {
        key: 'type',
        title: 'Type',
        width: 80,
        render: (value: unknown) => (
            <div className='flex flex-row items-center gap-2'>
                <div
                    style={{
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        backgroundColor: getTypeColor(typeof value === 'number' ? value : undefined)
                    }}
                />
                {String(value)}
            </div>
        )
    },
    {
        key: 'x',
        title: 'X',
        width: 100,
        render: (value: unknown) => formatAtomValue(value, 3)
    },
    {
        key: 'y',
        title: 'Y',
        width: 100,
        render: (value: unknown) => formatAtomValue(value, 3)
    },
    {
        key: 'z',
        title: 'Z',
        width: 100,
        render: (value: unknown) => formatAtomValue(value, 3)
    }
];

const BASE_ATOM_COLUMN_KEYS = new Set(BASE_ATOM_COLUMNS.map((column) => column.key));

const PluginAtomsTable = ({ trajectoryId, analysisId }: PluginAtomsTableProps) => {
    const currentTimestep = useEditorStore((state) => state.currentTimestep);

    // The table sits in the canvas, so it reads the atoms the way the canvas does.
    const { rows, propertyNames: properties } = useCanvasAtomPages({
        trajectoryId,
        analysisId: analysisId || 'default',
        timestep: currentTimestep
    }, ATOMS_PAGE_SIZE);

    const columns: PluginTableColumnConfig[] = useMemo(() => [
        ...BASE_ATOM_COLUMNS,
        ...properties
            .filter((prop) => !BASE_ATOM_COLUMN_KEYS.has(prop))
            .map((prop) => ({
                key: prop,
                title: prop,
                width: 120,
                render: (value: unknown) => formatAtomValue(value, 4)
            }))
    ], [properties]);

    return (
        <PluginCompactTable
            columns={columns}
            data={rows.data}
            hasMore={rows.hasMore}
            isLoading={rows.isLoading}
            isFetchingMore={rows.isFetchingMore}
            onLoadMore={rows.handleLoadMore}
            error={rows.error}
        />
    );
};

export default PluginAtomsTable;
