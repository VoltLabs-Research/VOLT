import { isAccessDeniedError } from '@/shared/errors/core/report-error';
import { usePages } from '@pollium/readable-react/query/usePages';
import { trajectoryRoutes } from '@volt/contracts/modules/trajectory/routes';
import { sileo } from 'sileo';
import { useCallback, useEffect, useMemo } from 'react';
import type { Trajectory } from '@volt/contracts/modules/trajectory/domain';

interface TrajectorySelectOption {
    value: string;
    title: string;
    description?: string;
};

interface UseTrajectorySelectorOptions {
    allowEmpty: boolean;
    emptyLabel: string;
}

interface UseTrajectorySelectorReturn {
    options: TrajectorySelectOption[];
    isLoading: boolean;
    loadMore: () => void;
}

const DEFAULT_LIMIT = 20;

export default function useTrajectorySelector({ allowEmpty, emptyLabel }: UseTrajectorySelectorOptions): UseTrajectorySelectorReturn {
    const pages = usePages(trajectoryRoutes.list, {}, { limit: DEFAULT_LIMIT, retry: 2 });
    const { items: allTrajectories, error, hasMore, loadingMore, loadMore: loadNextPage } = pages;
    const isLoading = pages.loading;

    useEffect(() => {
        if (error && !isAccessDeniedError(error)) {
            sileo.error({ title: 'Failed to load trajectories' });
        }
    }, [error]);

    const loadMore = useCallback(() => {
        if (!isLoading && !loadingMore && hasMore) {
            loadNextPage();
        }
    }, [isLoading, loadingMore, hasMore, loadNextPage]);

    const selectOptions = useMemo((): TrajectorySelectOption[] => {
        const result: TrajectorySelectOption[] = [];

        if (allowEmpty) {
            result.push({
                value: '',
                title: emptyLabel
            });
        }

        allTrajectories.forEach((trajectory: Trajectory) => {
            result.push({
                value: trajectory._id,
                title: trajectory.name
            });
        });

        return result;
    }, [allTrajectories, allowEmpty, emptyLabel]);

    return {
        options: selectOptions,
        isLoading: isLoading || loadingMore,
        loadMore
    };
}
