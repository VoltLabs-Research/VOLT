import type { Analysis, AnalysisRecord } from '@volt/contracts/modules/analysis/domain';

// A list row carries its plugin loaded; a single analysis, and global search, only its id.
export const resolveAnalysisPluginId = (analysis: Pick<Analysis | AnalysisRecord, 'plugin'>): string => {
    const { plugin } = analysis;
    return typeof plugin === 'string' ? plugin : plugin._id;
};
