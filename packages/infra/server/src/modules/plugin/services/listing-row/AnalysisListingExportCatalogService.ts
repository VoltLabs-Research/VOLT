import PluginEntity from '@modules/plugin/models/Plugin';
import { toPluginLike } from '@modules/plugin/services/plugin/PluginQueries';
import type { DaemonListingRow } from '@modules/plugin/services/listing-row/DaemonListingMapper';
import { collectAllDaemonPages } from '@modules/plugin/services/listing-row/DaemonListingPager';
import {
    aggregateListingTables,
    buildListingExportOptions
} from '@modules/plugin/services/listing-row/ListingTableAggregation';
import subListingExportCollector, {
    
    discoverSubListingReferences
} from '@modules/plugin/services/listing-row/SubListingExportCollector';
import type {
    ExportListingRowsByAnalysisIdInput,
    ExportListingRowsByAnalysisIdOutput,
    GetAnalysisListingExportOptionsOutput
} from '@modules/plugin/services/listing-row/ListingRowTypes';
import { enrichDaemonListingRows } from '@modules/plugin/services/listing-row/ListingRowEnrichmentService';
import AnalysisEntity from '@modules/analysis/models/Analysis';
import { Exporter } from '@volt/contracts/modules/plugin/enums';
import { DaemonCommand } from '@volt/contracts/modules/cluster/daemon-commands';

interface ExcludedExposureSet {
    ids: Set<string>;
    names: Set<string>;
}

interface AnalysisExportContext {
    analysis: AnalysisEntity | null;
    teamClusterId?: string;
    excludedExposures: ExcludedExposureSet;
}

const hasConfig = (config: Record<string, unknown> | undefined): config is Record<string, unknown> => {
    return config !== undefined && Object.keys(config).length > 0;
};

const emptyExcludedExposures = (): ExcludedExposureSet => ({
    ids: new Set<string>(),
    names: new Set<string>()
});

class AnalysisListingExportCatalogService {
    async getExportOptions(analysisId: string, teamId: string): Promise<GetAnalysisListingExportOptionsOutput> {
        const { analysis, teamClusterId, excludedExposures } = await this.resolveContext(analysisId, teamId);
        const rows = await this.collectEnrichedListingRows(teamClusterId, analysisId, excludedExposures);

        return {
            analysisId,
            hasConfig: hasConfig(analysis?.config),
            listings: buildListingExportOptions(rows),
            subListings: discoverSubListingReferences(rows).map((reference) => ({
                id: reference.id,
                exposureId: reference.exposureId,
                exposureName: reference.exposureName,
                timestep: reference.timestep,
                subListingName: reference.subListingName,
                label: reference.subListingName
            }))
        };
    }

    async buildExportPayload(input: ExportListingRowsByAnalysisIdInput): Promise<ExportListingRowsByAnalysisIdOutput> {
        const { analysis, teamClusterId, excludedExposures } = await this.resolveContext(input.analysisId, input.teamId);
        const config = analysis?.config;
        const rows = await this.collectEnrichedListingRows(teamClusterId, input.analysisId, excludedExposures);

        return {
            analysisId: input.analysisId,
            teamClusterId,
            config: hasConfig(config) ? config : undefined,
            listings: aggregateListingTables(input.analysisId, rows),
            subListings: teamClusterId
                ? await subListingExportCollector.collect(
                    teamClusterId,
                    input.teamId,
                    input.analysisId,
                    discoverSubListingReferences(rows)
                )
                : []
        };
    }

    private shouldExcludeExposure(row: DaemonListingRow, excluded: ExcludedExposureSet): boolean {
        return Boolean(row.exposureId && excluded.ids.has(row.exposureId))
            || Boolean(row.exposureName && excluded.names.has(row.exposureName));
    }

    private async resolveExcludedExposures(pluginId?: string): Promise<ExcludedExposureSet> {
        if (!pluginId) {
            return emptyExcludedExposures();
        }

        const pluginEntity = await PluginEntity.findOneBy({ id: pluginId });
        const exposures = pluginEntity ? toPluginLike(pluginEntity).props.exposures ?? [] : [];

        return exposures.reduce<ExcludedExposureSet>((accumulator, exposure) => {
            if (exposure.export?.exporter !== Exporter.MESH) {
                return accumulator;
            }

            if (exposure._id) {
                accumulator.ids.add(exposure._id);
            }

            if (exposure.name) {
                accumulator.names.add(exposure.name);
            }

            return accumulator;
        }, emptyExcludedExposures());
    }

    // Only an analysis of the team asking is read; another team's reads as one with no results.
    private async resolveContext(analysisId: string, teamId: string): Promise<AnalysisExportContext> {
        const analysis = await AnalysisEntity.findOneBy({
            id: analysisId,
            team: teamId
        });

        return {
            analysis,
            teamClusterId: analysis?.computeClusterId ?? undefined,
            excludedExposures: await this.resolveExcludedExposures(analysis?.plugin)
        };
    }

    private async collectEnrichedListingRows(
        teamClusterId: string | undefined,
        analysisId: string,
        excludedExposures: ExcludedExposureSet
    ): Promise<DaemonListingRow[]> {
        if (!teamClusterId) {
            return [];
        }

        const listingRows = await collectAllDaemonPages<DaemonListingRow>(
            teamClusterId,
            DaemonCommand.PluginListingsList,
            { analysisId }
        );

        return enrichDaemonListingRows({
            rows: listingRows.filter((row) => !this.shouldExcludeExposure(row, excludedExposures)),
            fallbackAnalysisId: analysisId
        });
    }
}

export default new AnalysisListingExportCatalogService();
