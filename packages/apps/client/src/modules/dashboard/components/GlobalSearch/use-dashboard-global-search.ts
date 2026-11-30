import useDebouncedValue from '@/shared/ui/hooks/use-debounced-value';
import { EMPTY_GLOBAL_SEARCH_RESULTS, MIN_SEARCH_QUERY_LENGTH } from '@/modules/dashboard/utils/global-search';
import useGlobalSearchKeyboardNavigation from './use-global-search-keyboard-navigation';
import { buildGlobalSearchSections } from '@/modules/dashboard/utils/global-search-sections';
import { useTeamStore } from '@/modules/team/store/team/use-team-store';
import { dashboardRoutes } from '@volt/contracts/modules/dashboard/routes';
import { useQuery } from '@pollium/readable-react/query/useQuery';
import {
    autoUpdate,
    flip,
    offset,
    shift,
    size,
    useDismiss,
    useFloating,
    useInteractions
} from '@floating-ui/react';
import { useEffect, useMemo, useState } from 'react';
import type { DashboardGlobalSearchItem } from '@/modules/dashboard/utils/global-search-sections';
import { useNavigate } from 'react-router-dom';
const SEARCH_DEBOUNCE_MS = 500;
const SEARCH_RESULT_LIMIT = 5;

const useDashboardGlobalSearch = () => {
    const navigate = useNavigate();
    const setSelectedTeamId = useTeamStore((state) => state.setSelectedTeamId);
    const [query, setQuery] = useState('');
    const trimmedQuery = query.trim();
    const isSearchableQuery = trimmedQuery.length >= MIN_SEARCH_QUERY_LENGTH;
    const debouncedInput = useDebouncedValue(isSearchableQuery ? trimmedQuery : '', SEARCH_DEBOUNCE_MS);
    const debouncedQuery = isSearchableQuery ? debouncedInput : '';
    const [showResults, setShowResults] = useState(false);

    const { refs, floatingStyles, context } = useFloating({
        open: showResults,
        onOpenChange: setShowResults,
        placement: 'bottom-start',
        middleware: [
            offset(8),
            flip({ padding: 8 }),
            shift({ padding: 8 }),
            size({
                apply({ rects, elements }) {
                    Object.assign(elements.floating.style, {
                        width: `${rects.reference.width}px`
                    });
                },
                padding: 8
            })
        ],
        whileElementsMounted: autoUpdate
    });

    const dismiss = useDismiss(context);
    const { getReferenceProps, getFloatingProps } = useInteractions([dismiss]);

    const searchQuery = useQuery(
        dashboardRoutes.getGlobalSearch,
        { query: { query: debouncedQuery, limit: SEARCH_RESULT_LIMIT } },
        { enabled: debouncedQuery.length >= MIN_SEARCH_QUERY_LENGTH }
    );

    const sections = useMemo(
        () => buildGlobalSearchSections(searchQuery.data ?? EMPTY_GLOBAL_SEARCH_RESULTS),
        [searchQuery.data]
    );
    const flattenedItems = useMemo(() => sections.flatMap((section) => section.items), [sections]);

    const handleSelect = (item: DashboardGlobalSearchItem) => {
        if (item.disabled) {
            return;
        }

        if (item.teamId) {
            setSelectedTeamId(item.teamId);
        }

        navigate(item.path);
        setQuery('');
        setShowResults(false);
    };

    const { activeIndex, handleKeyDown } = useGlobalSearchKeyboardNavigation({
        items: flattenedItems,
        showResults,
        setShowResults,
        onSelect: handleSelect
    });

    useEffect(() => {
        setShowResults(isSearchableQuery);
    }, [isSearchableQuery]);

    const isDebouncing = query.trim().length >= MIN_SEARCH_QUERY_LENGTH && query.trim() !== debouncedQuery;

    const handleFocus = () => {
        if (query.trim().length >= MIN_SEARCH_QUERY_LENGTH) {
            setShowResults(true);
        }
    };

    return {
        refs,
        floatingStyles,
        getReferenceProps,
        getFloatingProps,
        query,
        showResults,
        sections,
        activeIndex,
        totalResults: flattenedItems.length,
        isLoading: isDebouncing || (debouncedQuery.length >= MIN_SEARCH_QUERY_LENGTH && searchQuery.loading),
        setQuery,
        handleFocus,
        handleKeyDown,
        handleSelect
    };
};

export default useDashboardGlobalSearch;
