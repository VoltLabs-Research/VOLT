import { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import DocumentListing from '@/shared/ui/components/DocumentListing';
import SubListingDetailPanel from '@/modules/plugin/components/listing/SubListingDetailPanel';
import RecoveryState, { RecoveryStateTone } from '@/shared/ui/components/RecoveryState';
import formatSnakeCaseToTitle from '@/modules/plugin/utils/listing/format-snake-case';
import { useSubListingPages } from '@/modules/plugin/hooks/listing/queries';
import { useMetaPageRows } from '@/modules/plugin/hooks/listing/use-meta-pages';
import { pluginCopy } from '@/modules/plugin/i18n/errors';
import { buildDocumentSubListingColumnSnapshot, type SubListingColumnSnapshot } from '@/modules/plugin/components/listing/sub-listing-columns';
import { resolvePersistenceKey } from '@/shared/ui/components/DocumentListing/use-listing-view-preferences';

interface SubListingRow extends Record<string, unknown> {
    _id: string;
}

const PAGE_SIZE = 20;

const parseNames = (raw: string | null): string[] => {
    if(!raw) return [];
    return raw.split(',').map((entry) => entry.trim()).filter(Boolean);
};

const SubListingsPage = () => {
    const params = useParams();
    const [searchParams] = useSearchParams();

    const analysisId = params.analysisId ?? '';
    const exposureId = searchParams.get('exposureId') ?? '';
    const timestepRaw = searchParams.get('timestep');
    const timestep = timestepRaw !== null ? Number(timestepRaw) : Number.NaN;
    const namesRaw = searchParams.get('names') ?? '';

    const names = useMemo(() => parseNames(namesRaw), [namesRaw]);

    const listingName = `sub-listings:${analysisId}:${exposureId}:${timestep}`;

    const [activeTab, setActiveTab] = useState(() => {
        const persistedTab = searchParams.get(`${resolvePersistenceKey([listingName])}-tab`);
        if(persistedTab && names.includes(persistedTab)) return persistedTab;

        const tabFromUrl = searchParams.get('tab');
        if(tabFromUrl && names.includes(tabFromUrl)) return tabFromUrl;

        return names[0] ?? '';
    });
    const [snapshotsByTab, setSnapshotsByTab] = useState<Record<string, SubListingColumnSnapshot<SubListingRow>>>({});
    const [selectedRow, setSelectedRow] = useState<SubListingRow | null>(null);

    useEffect(() => {
        setActiveTab((current) => {
            if(current && names.includes(current)) return current;
            return names[0] ?? '';
        });
        setSnapshotsByTab({});
    }, [analysisId, exposureId, timestep, names]);

    useEffect(() => {
        setSelectedRow(null);
    }, [activeTab]);

    const missingParams: string[] = [];
    if(!analysisId) missingParams.push('analysisId');
    if(!exposureId) missingParams.push('exposureId');
    if(!Number.isFinite(timestep)) missingParams.push('timestep');

    const paramsValid = missingParams.length === 0;
    const hasNames = names.length > 0;

    const tabs = useMemo(() => names.map((name) => ({
        id: name,
        label: formatSnakeCaseToTitle(name)
    })), [names]);

    const pages = useSubListingPages(
        { subListingName: activeTab, analysisId, exposureId, timestep },
        { limit: PAGE_SIZE, enabled: paramsValid && hasNames && Boolean(activeTab) }
    );
    const rows = useMetaPageRows(
        { ...pages, items: pages.items as SubListingRow[] },
        'Failed to load sub-listing.',
        pluginCopy
    );

    // The columns come with the first page; each tab keeps its own once read.
    const firstColumns = pages.meta?.columns;
    const firstRows = rows.data;
    useEffect(() => {
        if (!firstColumns || !activeTab) return;
        setSnapshotsByTab((previous) => previous[activeTab] ? previous : {
            ...previous,
            [activeTab]: buildDocumentSubListingColumnSnapshot(firstColumns, firstRows)
        });
    }, [activeTab, firstColumns, firstRows]);

    const columns = snapshotsByTab[activeTab]?.columns ?? [];

    const handleItemClick = (item: SubListingRow) => {
        setSelectedRow((current) => {
            if(!current) return item;
            return current._id === item._id ? null : item;
        });
        return true;
    };

    if(!paramsValid){
        return (
            <div className='flex h-full min-h-0 w-full flex-row overflow-hidden max-[900px]:flex-col'>
                <RecoveryState
                    title='Missing required parameters'
                    description={`This page needs ${missingParams.join(', ')} in the URL.`}
                    tone={RecoveryStateTone.Error}
                />
            </div>
        );
    }

    if(!hasNames){
        return (
            <div className='flex h-full min-h-0 w-full flex-row overflow-hidden max-[900px]:flex-col'>
                <RecoveryState
                    title='No sub-listings available'
                    description='This exposure has no sub-listings to display.'
                />
            </div>
        );
    }

    return (
        <div className='flex h-full min-h-0 w-full flex-row overflow-hidden max-[900px]:flex-col'>
            <div className='flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden'>
                <DocumentListing<SubListingRow>
                    title={activeTab ? formatSnakeCaseToTitle(activeTab) : 'Sub-Listings'}
                    description={`Timestep ${timestep}`}
                    name={listingName}
                    rows={rows}
                    columns={columns}
                    tabs={tabs}
                    defaultTabId={activeTab || undefined}
                    onTabChange={setActiveTab}
                    onItemClick={handleItemClick}
                    hideTabs={tabs.length <= 1}
                    emptyMessage='No rows to display for this sub-listing.'
                />
            </div>
            {selectedRow && (
                <div className='flex min-h-0 flex-col overflow-hidden flex-[0_0_clamp(320px,38%,520px)] py-3 pr-3 max-[900px]:flex-[0_0_45%] max-[900px]:pl-3'>
                    <SubListingDetailPanel
                        row={selectedRow}
                        columns={columns}
                        onClose={() => setSelectedRow(null)}
                    />
                </div>
            )}
        </div>
    );
};

export default SubListingsPage;
