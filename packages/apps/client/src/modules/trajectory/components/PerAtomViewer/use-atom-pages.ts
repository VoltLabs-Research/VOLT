import trajectoryService from '@/modules/trajectory/api/services/trajectory-service';
import { readCanvasAtoms } from '@/modules/trajectory/api/services/atoms-binary-request';
import { atomsToAoS } from '@/modules/trajectory/utils/decode-atoms-binary';
import { trajectoryCopy } from '@/modules/trajectory/i18n/errors';
import { isAccessDeniedError, resolveErrorTitle } from '@/shared/errors/core/report-error';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AtomData, GetAtomsInput, GetAtomsResponse } from '@/modules/trajectory/api/services/trajectory-service';
import type { ListingRows } from '@/shared/ui/components/DocumentListing/use-listing-pages';

export interface AtomListingRow extends AtomData {
    _id: string;
}

interface AtomFrame {
    trajectoryId?: string;
    analysisId?: string;
    timestep?: number;
}

interface AtomPagesState {
    key: string;
    pages: GetAtomsResponse[];
    loading: boolean;
    error: unknown;
}

const EMPTY_PROPERTIES: string[] = [];

const keyOf = ({ trajectoryId, analysisId, timestep }: AtomFrame) => `${trajectoryId}:${analysisId ?? ''}:${timestep}`;

type ReadAtoms = (params: GetAtomsInput) => Promise<GetAtomsResponse>;

/**
 * A frame's atoms as listing rows, a page at a time. The atoms answer is a column buffer rather than
 * a page of documents, so it is read with call() and kept here instead of in readable's cache. The
 * canvas passes its own `read`, which takes the public route on a public canvas.
 */
const useAtomPages = (
    frame: AtomFrame,
    limit: number,
    read: ReadAtoms = trajectoryService.getAtoms
): { rows: ListingRows<AtomListingRow>; propertyNames: string[] } => {
    const { trajectoryId, analysisId, timestep } = frame;
    const enabled = Boolean(trajectoryId) && timestep !== undefined;
    const key = keyOf(frame);
    const [state, setState] = useState<AtomPagesState>({ key, pages: [], loading: enabled, error: undefined });
    const keyRef = useRef(key);
    keyRef.current = key;

    const loadPage = useCallback(async (page: number) => {
        if (!trajectoryId || timestep === undefined) return;

        const requestedKey = keyOf({ trajectoryId, analysisId, timestep });
        setState((current) => ({ ...current, loading: true, error: undefined }));
        try {
            const loaded = await read({ trajectoryId, analysisId, timestep, page, limit });
            if (keyRef.current !== requestedKey) return;
            setState((current) => ({ ...current, pages: [...current.pages.slice(0, page - 1), loaded], loading: false }));
        } catch (error: unknown) {
            if (keyRef.current !== requestedKey) return;
            setState((current) => ({ ...current, loading: false, error }));
        }
    }, [analysisId, limit, read, timestep, trajectoryId]);

    useEffect(() => {
        setState({ key, pages: [], loading: enabled, error: undefined });
        if (enabled) void loadPage(1);
    }, [enabled, key, loadPage]);

    const { pages, loading, error } = state.key === key ? state : { pages: [], loading: enabled, error: undefined };
    const last = pages[pages.length - 1];
    const hasMore = last !== undefined && last.page < last.totalPages;

    const data = useMemo(() => pages.flatMap((page) => atomsToAoS(page).map((atom) => ({
        ...atom,
        _id: String(atom.id)
    }))), [pages]);

    const rows = useMemo<ListingRows<AtomListingRow>>(() => ({
        data,
        isLoading: loading && pages.length === 0,
        isFetchingMore: loading && pages.length > 0,
        hasMore,
        error: error ? resolveErrorTitle(error, 'Failed to load the atoms', trajectoryCopy) : null,
        isAccessDenied: isAccessDeniedError(error),
        handleLoadMore: () => {
            if (!loading && hasMore) void loadPage(pages.length + 1);
        },
        refresh: () => {
            setState({ key, pages: [], loading: true, error: undefined });
            void loadPage(1);
        }
    }), [data, error, hasMore, key, loadPage, loading, pages.length]);

    return { rows, propertyNames: pages[0]?.propertyNames ?? EMPTY_PROPERTIES };
};

/** A frame's atoms as the canvas reads them: through the public route when it was opened from a link. */
export const useCanvasAtomPages = (frame: AtomFrame, limit: number) => useAtomPages(frame, limit, readCanvasAtoms);

export default useAtomPages;
