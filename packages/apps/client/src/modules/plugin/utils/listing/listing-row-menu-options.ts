import { Eye, Table, Trash2 } from 'lucide-react';
import formatSnakeCaseToTitle from '@/modules/plugin/utils/listing/format-snake-case';
import { buildAtomsViewerPath } from '@/modules/trajectory/utils/build-atoms-viewer-path';
import type { MenuOption } from '@/shared/contracts/menu';
import type { ListingRowData } from '@volt/contracts/modules/plugin/listing';

interface BuildSubListingsPathParams {
    trajectoryId: string;
    analysisId: string;
    exposureId: string;
    timestep: number;
    subListingNames: string[];
    activeSubListingName: string;
}

const buildSubListingsPath = ({
    trajectoryId,
    analysisId,
    exposureId,
    timestep,
    subListingNames,
    activeSubListingName
}: BuildSubListingsPathParams): string => {
    const searchParams = new URLSearchParams({
        exposureId,
        timestep: String(timestep),
        names: subListingNames.join(','),
        tab: activeSubListingName
    });

    return `/dashboard/trajectory/${trajectoryId}/analysis/${analysisId}/sub-listings?${searchParams.toString()}`;
};

interface ListingRowSubListingTarget {
    analysisId: string;
    exposureId: string;
    timestep: number;
    subListingName: string;
}

interface ListingRowMenuOptionsParams {
    row: ListingRowData;
    subListingNames: string[];
    navigate: (path: string) => void;

    onDelete?: () => void;

    onViewSubListing?: (target: ListingRowSubListingTarget) => void;

    allowRowNavigation?: boolean;
}

export const buildListingRowMenuOptions = ({
    row,
    subListingNames,
    navigate,
    onDelete,
    onViewSubListing,
    allowRowNavigation = true
}: ListingRowMenuOptionsParams): MenuOption[] => {
    const { trajectoryId, analysisId, exposureId, timestep } = row;
    const options: MenuOption[] = [];

    if(allowRowNavigation && trajectoryId && analysisId && timestep !== undefined){
        options.push({
            label: 'Inspect Atoms',
            icon: Eye,
            onClick: () => navigate(buildAtomsViewerPath({
                trajectoryId,
                analysisId,
                timestep
            }))
        });

        for(const subListingName of subListingNames){
            options.push({
                label: `View ${formatSnakeCaseToTitle(subListingName)}`,
                icon: Table,
                onClick: () => {
                    if(!exposureId) return;
                    if(onViewSubListing){
                        onViewSubListing({
                            analysisId,
                            exposureId,
                            timestep,
                            subListingName
                        });
                        return;
                    }
                    navigate(buildSubListingsPath({
                        trajectoryId,
                        analysisId,
                        exposureId,
                        timestep,
                        subListingNames,
                        activeSubListingName: subListingName
                    }));
                }
            });
        }
    }

    if(analysisId && onDelete){
        options.push({
            label: 'Delete',
            icon: Trash2,
            onClick: onDelete,
            destructive: true
        });
    }

    return options;
};
