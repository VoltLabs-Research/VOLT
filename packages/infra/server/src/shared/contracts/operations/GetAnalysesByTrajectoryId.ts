import type { AnalysisProps } from '@shared/contracts/types/AnalysisProps';
import type { Paginated } from '@pollium/readable/http/responses';

export interface GetAnalysesByTrajectoryItemView extends Omit<AnalysisProps, 'plugin'> {
    _id: string;
    plugin: string;
    pluginDisplayName: string;
}

export type GetAnalysesByTrajectoryIdOutput = Paginated<GetAnalysesByTrajectoryItemView>;
