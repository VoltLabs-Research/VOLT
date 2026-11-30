import { sceneArtifactCopy } from '@/modules/trajectory/i18n/errors';
import DocumentListing from '@/shared/ui/components/DocumentListing';
import useListingPages from '@/shared/ui/components/DocumentListing/use-listing-pages';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import { dateColumn, enumColumn, populatedNameColumn, statusColumn } from '@/shared/ui/utils/column-presets';
import type { SceneArtifact } from '@volt/contracts/modules/trajectory/domain';
import type { ColumnConfig } from '@/shared/ui/components/DocumentListingTable';

const COLUMNS: ColumnConfig<SceneArtifact>[] = [
    {
        key: 'displayName',
        title: 'Display Name',
        sortable: true,
        render: (value) => <span className='font-medium text-foreground'>{String(value)}</span>,
        skeleton: {
            variant: 'text',
            width: 180
        }
    },
    enumColumn<SceneArtifact>('sourceType', 'Source', {
        sortable: true,
        width: 120
    }),
    populatedNameColumn<SceneArtifact>('trajectory', 'Trajectory', { width: 180 }),
    {
        key: 'timestep',
        title: 'Timestep',
        sortable: true,
        numeric: true,
        render: (value) => (typeof value === 'number' ? value.toLocaleString() : '-'),
        skeleton: {
            variant: 'text',
            width: 80
        }
    },
    statusColumn<SceneArtifact>('status', 'Status', {
        sortable: true,
        width: 90
    }),
    dateColumn<SceneArtifact>('updatedAt', 'Updated At', {
        width: 110,
        withTitle: true
    })
];

const TrajectoryArtifactsListing = () => {
    const rows = useListingPages(trajectoryRoutes.listTeamSceneArtifacts, {}, {
        failedTitle: 'Failed to load trajectory artifacts',
        copy: sceneArtifactCopy
    });

    return (
        <DocumentListing<SceneArtifact>
            name='trajectory-artifacts'
            rows={rows}
            title='Trajectory Artifacts'
            columns={COLUMNS}
            emptyMessage='No trajectory artifacts found for this team.'
        />
    );
};

export default TrajectoryArtifactsListing;
