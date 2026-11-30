import SimulationSkeletonCard from '../SimulationSkeletonCard';
import SimulationCard from '../SimulationCard';
import { trajectoryCopy } from '@/modules/trajectory/i18n/errors';
import DocumentListing from '@/shared/ui/components/DocumentListing';
import useListingPages from '@/shared/ui/components/DocumentListing/use-listing-pages';
import useListingSearch from '@/shared/ui/hooks/use-listing-search';
import { useQuery } from '@pollium/readable-react/query/useQuery';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import { useCallback, useEffect } from 'react';
import type { DiscoverTeam, PublicTrajectory, Trajectory } from '@volt/contracts/modules/trajectory/domain';

export interface PublicSimulationGridSummary {
    team: DiscoverTeam | null;
    total: number;
}

interface PublicSimulationGridProps {
    teamId?: string;
    onPublicListingChange?: (summary: PublicSimulationGridSummary) => void;
}

const LIMIT = 20;

const renderGridSkeleton = () => <SimulationSkeletonCard n={8} />;

const PublicSimulationGrid = ({ teamId, onPublicListingChange }: PublicSimulationGridProps) => {
    // The team is the public page's own, named in its URL; a visitor has no team selected.
    const target = teamId ? { path: { teamId } } : null;
    const rows = useListingPages(trajectoryRoutes.discoverListPublicTrajectories, target ?? undefined, {
        limit: LIMIT,
        enabled: Boolean(teamId),
        failedTitle: 'Failed to load public trajectories',
        copy: trajectoryCopy
    });

    // The page's meta names the team and how many trajectories match; one row is enough to read it.
    const search = useListingSearch().search.trim();
    const summary = useQuery(
        trajectoryRoutes.discoverListPublicTrajectories,
        target && { ...target, query: { limit: 1, ...(search ? { search } : {}) } }
    );
    const summaryPage = summary.data;

    useEffect(() => {
        if (!summaryPage) return;

        onPublicListingChange?.({
            team: summaryPage.meta.team ?? null,
            total: summaryPage.meta.total
        });
    }, [onPublicListingChange, summaryPage]);

    const renderGridItem = useCallback((trajectory: PublicTrajectory) => (
        <SimulationCard
            trajectory={trajectory as Trajectory}
            isSelected={false}
            readOnly
            discoverTeamId={teamId}
        />
    ), [teamId]);

    return (
        <DocumentListing<PublicTrajectory>
            name='discover-trajectories'
            rows={rows}
            title='Public trajectories'
            view='grid'
            renderGridItem={renderGridItem}
            renderGridSkeleton={renderGridSkeleton}
            hideHeader
            hideTabs
            includeCopyDocumentId={false}
            emptyTitle='No public trajectories'
            emptyMessage='This team has no public trajectories.'
            gridClassName='gap-4 max-md:p-0'
        />
    );
};

export default PublicSimulationGrid;
