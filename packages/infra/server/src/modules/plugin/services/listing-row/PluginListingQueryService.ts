import {
    mapDaemonRow,
    mapDaemonRowByAnalysis,
    toListingRowId,
    type DaemonListingRow,
    type DaemonPaginatedResult,
    type DaemonSubListingRow
} from '@modules/plugin/services/listing-row/DaemonListingMapper';
import {
    buildListingColumns,
    buildListingExportColumns,
    enrichDaemonListingRows
} from '@modules/plugin/services/listing-row/ListingRowEnrichmentService';
import { collectAllDaemonPages } from '@modules/plugin/services/listing-row/DaemonListingPager';
import {
    resolveAnalysisCluster,
    resolvePluginListingSource
} from '@modules/plugin/services/listing-row/ListingSourceResolver';
import type {
    GetListingRowsByAnalysisIdInput,
    GetListingRowsByAnalysisIdOutput
} from '@modules/plugin/services/listing-row/ListingRowTypes';
import teamClusterDaemonClient from '@modules/cluster/services/team-cluster/TeamClusterDaemonClient';
import type {
    ExportPluginListingDocumentsInput,
    GetPluginListingDocumentsInput,
    GetPluginListingDocumentsOutput
} from '@shared/contracts/operations/GetPluginListingDocuments';
import type { GetSubListingInput } from '@shared/contracts/operations/GetSubListing';
import { createSerializedDownloadResponse } from '@shared/http/responses/download-response';
import { paginate, type Page } from '@shared/persistence/paginate';
import { ExportType } from '@shared/persistence/persistence';
import { DaemonCommand } from '@volt/contracts/modules/cluster/daemon-commands';
import type { Paginated, RawResponse } from '@pollium/readable/http/responses';
import type { SubListingColumn } from '@volt/contracts/modules/plugin/listing';

export { LISTING_PAGE } from '@modules/plugin/services/listing-row/ListingRowTypes';

export type SubListingInput = Omit<GetSubListingInput, 'page' | 'limit'>;

export interface SubListingMeta {
    subListingName: string;
    columns: SubListingColumn[];
}

export type SubListingOutput = Paginated<Record<string, unknown> & { _id: string }, SubListingMeta>;

// The daemon still pages by page number. A page asked for by offset is read from the page it falls
// in, and the answer says the offset its rows start at.
const daemonPageOf = (page: Page): number => Math.floor(page.offset / page.limit) + 1;

const answeredPage = (daemonPage: number, limit: number): Page => ({
    limit,
    offset: (daemonPage - 1) * limit
});

class PluginListingQueryService {
    async getListingRowsByAnalysisId(input: GetListingRowsByAnalysisIdInput, page: Page): Promise<GetListingRowsByAnalysisIdOutput> {
        const daemonPage = daemonPageOf(page);
        const teamClusterId = await resolveAnalysisCluster(input.analysisId, input.teamId);
        if (!teamClusterId) {
            return paginate([[], 0], answeredPage(daemonPage, page.limit));
        }

        const daemonResult = await this.#listListings(teamClusterId, {
            teamId: input.teamId,
            analysisId: input.analysisId,
            page: daemonPage,
            limit: page.limit
        });
        const rows = await enrichDaemonListingRows({
            rows: daemonResult.data,
            fallbackAnalysisId: input.analysisId
        });

        return paginate([rows.map(mapDaemonRowByAnalysis), daemonResult.total || 0], answeredPage(daemonPage, page.limit));
    }

    async getPluginListingDocuments(input: GetPluginListingDocumentsInput, page: Page): Promise<GetPluginListingDocumentsOutput> {
        const daemonPage = daemonPageOf(page);
        const resolved = await resolvePluginListingSource(input);
        if (!resolved) {
            return paginate([[], 0], answeredPage(daemonPage, page.limit), {
                pluginId: input.pluginId,
                exposureName: input.exposureName || '',
                exposureId: input.exposureId || '',
                columns: [],
                subListingNames: []
            });
        }

        const daemonResult = await this.#listListings(resolved.teamClusterId, {
            ...this.#pluginListingFilter(input, resolved.analysisId),
            page: daemonPage,
            limit: page.limit
        });
        const rows = await enrichDaemonListingRows({
            rows: daemonResult.data,
            fallbackAnalysisId: resolved.analysisId
        });
        const firstRow = rows[0];

        return paginate([rows.map(mapDaemonRow), daemonResult.total || 0], answeredPage(daemonPage, page.limit), {
            pluginId: input.pluginId,
            exposureName: input.exposureName || firstRow?.exposureName || '',
            exposureId: input.exposureId || firstRow?.exposureId || '',
            columns: buildListingColumns(rows, daemonResult.columns),
            subListingNames: daemonResult.subListingNames ?? firstRow?.subListingNames ?? []
        });
    }

    async exportPluginListingDocuments(input: ExportPluginListingDocumentsInput): Promise<RawResponse> {
        const format = input.format ?? ExportType.Json;
        const resolved = await resolvePluginListingSource(input);

        if (!resolved) {
            return createSerializedDownloadResponse({
                filename: `${input.pluginId}_${input.exposureId || 'unknown'}_listing`,
                format,
                rows: [],
                columns: []
            });
        }

        const rows = await enrichDaemonListingRows({
            rows: await collectAllDaemonPages<DaemonListingRow>(
                resolved.teamClusterId,
                DaemonCommand.PluginListingsList,
                this.#pluginListingFilter(input, resolved.analysisId)
            ),
            fallbackAnalysisId: resolved.analysisId
        });

        return createSerializedDownloadResponse({
            filename: `${input.pluginId}_${input.exposureId || rows[0]?.exposureId || ''}_listing`,
            format,
            rows: rows.map(mapDaemonRow),
            columns: buildListingExportColumns(rows)
        });
    }

    async getSubListing(input: SubListingInput, page: Page): Promise<SubListingOutput> {
        const daemonPage = daemonPageOf(page);
        const teamClusterId = await resolveAnalysisCluster(input.analysisId, input.teamId);
        if (!teamClusterId) {
            return paginate([[], 0], answeredPage(daemonPage, page.limit), {
                subListingName: input.subListingName,
                columns: []
            });
        }

        const daemonResult = await teamClusterDaemonClient.command<DaemonPaginatedResult<DaemonSubListingRow>>(
            teamClusterId,
            DaemonCommand.PluginSubListingsList,
            {
                teamId: input.teamId,
                analysisId: input.analysisId,
                exposureId: input.exposureId,
                timestep: input.timestep,
                subListingName: input.subListingName,
                page: daemonPage,
                limit: page.limit
            }
        );

        const rows = daemonResult.data.map((doc) => ({
            _id: toListingRowId(doc._id),
            ...(doc.row ?? {})
        }));

        return paginate([rows, daemonResult.total || 0], answeredPage(daemonPage, page.limit), {
            subListingName: input.subListingName,
            columns: Object.keys(daemonResult.data[0]?.row ?? {}).map((key) => ({
                label: key,
                sortable: true
            }))
        });
    }

    #listListings(teamClusterId: string, payload: Record<string, unknown>): Promise<DaemonPaginatedResult> {
        return teamClusterDaemonClient.command<DaemonPaginatedResult>(
            teamClusterId,
            DaemonCommand.PluginListingsList,
            payload
        );
    }

    #pluginListingFilter(
        input: GetPluginListingDocumentsInput | ExportPluginListingDocumentsInput,
        analysisId: string
    ): Record<string, unknown> {
        return {
            pluginId: input.pluginId,
            teamId: input.teamId,
            analysisId,
            trajectoryId: input.trajectoryId,
            exposureId: input.exposureId,
            exposureName: input.exposureName
        };
    }
}

export default new PluginListingQueryService();
