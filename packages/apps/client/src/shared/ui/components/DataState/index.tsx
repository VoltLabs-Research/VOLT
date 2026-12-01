import AccessDenied from '@/shared/ui/components/AccessDenied';
import RecoveryState, { RecoveryStateTone } from '@/shared/ui/components/RecoveryState';
import { isAccessDeniedError, requiredRoleOf, resolveErrorTitle } from '@/shared/errors/core/report-error';
import { QueryState } from '@pollium/readable-react/states/QueryState';
import type { ErrorCopy } from '@pollium/readable-react/errors/copy';
import type { Query } from '@pollium/readable-react/query/useQuery';
import type { ReactNode } from 'react';

interface DataStateProps<T> {
    query: Pick<Query<T>, 'data' | 'loading' | 'error' | 'reload'>;
    // A skeleton shaped like what loads; it shows only until the first answer.
    loading: ReactNode;
    empty?: ReactNode;
    isEmpty?: (data: T) => boolean;
    // What a failed first load says, above the copy of its code.
    failedTitle: string;
    // The domain's error copy, from copyFor() over its error table.
    copy?: ErrorCopy;
    className?: string;
    children: (data: T) => ReactNode;
}

/**
 * readable-react's QueryState with VOLT's states: the skeleton while the first answer loads, an
 * access-denied state for a 403, an error with a retry for any other failure, and the empty state.
 * A reload that fails keeps what is on screen.
 */
const DataState = <T,>({ query, loading, empty, isEmpty, failedTitle, copy, className, children }: DataStateProps<T>) => (
    <QueryState
        query={query}
        loading={loading}
        empty={empty}
        isEmpty={isEmpty}
        failed={(error, retry) => isAccessDeniedError(error)
            ? <AccessDenied className={className} requiredRole={requiredRoleOf(error)} />
            : (
                <RecoveryState
                    className={className}
                    tone={RecoveryStateTone.Error}
                    title={failedTitle}
                    description={resolveErrorTitle(error, 'Please try again.', copy)}
                    onRetry={retry}
                />
            )}
    >
        {children}
    </QueryState>
);

export default DataState;
