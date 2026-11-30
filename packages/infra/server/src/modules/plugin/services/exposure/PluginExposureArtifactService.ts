import { RuntimeError } from '@pollium/readable/app/errors';
import AnalysisEntity from '@modules/analysis/models/Analysis';
import pluginExposureExportService from '@modules/plugin/services/exposure/PluginExposureExportService';
import PluginEntity from '@modules/plugin/models/Plugin';
import { toPluginLike } from '@modules/plugin/services/plugin/PluginQueries';
import SceneArtifactEntity from '@modules/trajectory/models/SceneArtifact';
import TrajectoryEntity from '@modules/trajectory/models/Trajectory';
import { getClusterGlbStream } from '@shared/utilities/glb-stream-resolution';
import type { RawResponse } from '@pollium/readable/http/responses';
import type { GetPluginExposureExportInput } from '@shared/contracts/operations/GetPluginExposureExport';
import type {
    GetPluginExposureGLBInput,
    GetPluginExposureGLBOutput
} from '@shared/contracts/operations/GetPluginExposureGLB';
import type { SceneArtifactParams } from '@volt/contracts/modules/trajectory/domain';
import { createDownloadStreamResponse } from '@shared/http/responses/download-response';
import logger from '@shared/logger';
import type {
    GetPluginExposurePanelsResponse,
    PanelDocument,
    ResolvedPanelBlock
} from '@volt/contracts/modules/plugin/panel';
import objectGatewayClient from '@modules/cluster/services/object-gateway/TeamClusterObjectGatewayClient';
import { SceneArtifactErrors } from '@volt/contracts/modules/trajectory/errors';
import { PluginErrors } from '@volt/contracts/modules/plugin/errors';
import { AnalysisErrors } from '@volt/contracts/modules/analysis/errors';
import { isNotFound } from '@shared/errors/upstream-error';

export interface GetPluginExposurePanelsInput {
    teamId: string;
    analysisId: string;
    timestep: number;
}

export interface GetPluginExposureChartInput {
    teamId: string;
    artifactId: string;
}

const IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable';

const PANEL_EXPORTER = 'PanelExporter';
const SUPPORTED_PANEL_DOCUMENT_VERSION = 1;

const MAX_PANEL_DOCUMENTS = 32;
const MAX_PANEL_TOTAL_BYTES = 4 * 1024 * 1024;

const PANEL_BLOCK_KINDS = new Set(['table', 'chart', 'stat', 'omitted']);

const matchesExposureParams = (params: SceneArtifactParams | null | undefined, exposureId: string): boolean => {
    const entries = Object.entries(params ?? {}).filter(([, value]) => value !== undefined);

    return entries.length === 1
        && entries[0][0] === 'exposureId'
        && entries[0][1] === exposureId;
};

class PluginExposureArtifactService {
    async getExposureGLB(input: GetPluginExposureGLBInput): Promise<GetPluginExposureGLBOutput> {
        await this.#requireTeamAnalysis(input.analysisId, input.teamId);

        const artifactCandidates = await SceneArtifactEntity.findBy({
            trajectory: input.trajectoryId,
            analysis: input.analysisId,
            sourceType: 'plugin-exposure',
            timestep: Number(input.timestep)
        });

        const artifact = artifactCandidates.find((candidate) =>
            matchesExposureParams(candidate.params, input.exposureId));

        if (!artifact) {
            throw SceneArtifactErrors.NotFound();
        }

        try {
            const response = await getClusterGlbStream(
                objectGatewayClient,
                artifact.storageClusterId,
                artifact.objectName,
                { acceptEncoding: input.acceptEncoding }
            );

            return createDownloadStreamResponse({
                stream: response.stream,
                contentType: 'model/gltf-binary',
                contentLength: response.size,
                disposition: 'inline',
                filename: response.objectName,
                cacheControl: IMMUTABLE_CACHE_CONTROL,
                extraHeaders: {
                    ...(response.contentEncoding === 'identity'
                        ? {}
                        : { 'X-Volt-Resource-Encoding': response.contentEncoding }),
                    ...(response.negotiatedContentEncoding
                        ? {
                            'Content-Encoding': response.negotiatedContentEncoding,
                            Vary: 'Accept-Encoding'
                        }
                        : {}),
                    ...(response.etag ? { ETag: response.etag } : {}),
                    ...(response.lastModified
                        ? { 'Last-Modified': response.lastModified.toUTCString() }
                        : {})
                }
            });
        } catch (error) {
            if (isNotFound(error)) {
                throw SceneArtifactErrors.NotFound();
            }

            if (error instanceof RuntimeError) {
                throw error;
            }

            logger.error(error, `Unexpected failure reading plugin exposure GLB teamClusterId=${artifact.storageClusterId} objectName=${artifact.objectName}`);

            throw new Error('Failed to read plugin exposure GLB from team cluster daemon');
        }
    }

    async getExposureChart(input: GetPluginExposureChartInput): Promise<RawResponse> {
        const artifact = await SceneArtifactEntity.findOneBy({ id: input.artifactId });
        if (!artifact || artifact.sourceType !== 'plugin-exposure') {
            throw SceneArtifactErrors.NotFound();
        }

        const trajectory = await TrajectoryEntity.findOneBy({ id: artifact.trajectory });
        if (!trajectory || trajectory.team !== input.teamId) {
            throw SceneArtifactErrors.NotFound();
        }

        const isChart = artifact.objectName.endsWith('.png')
            && (artifact.metadata.exporter === 'ChartExporter' || artifact.metadata.exportType === 'chart-png');
        if (!isChart) {
            throw PluginErrors.ExposureChartUnsupportedArtifact();
        }

        try {
            const response = await objectGatewayClient.getStream(
                artifact.storageClusterId,
                artifact.storageBucket,
                artifact.objectName
            );

            return createDownloadStreamResponse({
                stream: response.stream,
                contentType: 'image/png',
                contentLength: response.contentLength,
                disposition: 'inline',
                filename: artifact.displayName || 'plugin-chart.png',
                cacheControl: IMMUTABLE_CACHE_CONTROL
            });
        } catch (error) {
            if (isNotFound(error)) {
                throw SceneArtifactErrors.NotFound();
            }

            throw new Error('Failed to read plugin chart from team cluster daemon');
        }
    }

    async getExposureExport(input: GetPluginExposureExportInput): Promise<RawResponse> {
        const analysis = await this.#requireTeamAnalysis(input.analysisId, input.teamId);
        const pluginEntity = await PluginEntity.findOneBy({ id: analysis.plugin });
        const pluginName = pluginEntity
            ? toPluginLike(pluginEntity).props.modifier?.name || analysis.plugin
            : analysis.plugin;

        return pluginExposureExportService.exportAnalysisExposureBundle({
            analysisId: input.analysisId,
            trajectoryId: analysis.trajectory,
            pluginName
        });
    }


    async getExposurePanels(input: GetPluginExposurePanelsInput): Promise<GetPluginExposurePanelsResponse>{
        const analysis = await this.#requireTeamAnalysis(input.analysisId, input.teamId);

        const artifacts = await SceneArtifactEntity.findBy({
            trajectory: analysis.trajectory,
            analysis: analysis.id,
            sourceType: 'plugin-exposure',
            timestep: input.timestep
        });

        const panelArtifacts = artifacts
            .filter((artifact) => artifact.metadata?.exporter === PANEL_EXPORTER)
            .slice(0, MAX_PANEL_DOCUMENTS);

        const panels: PanelDocument[] = [];
        const unreadable: { exposureId: string; reason: string }[] = [];
        let totalBytes = 0;

        for(const artifact of panelArtifacts){
            const exposureId = artifact.metadata?.exposureId ?? artifact.objectName;

            if(!artifact.storageClusterId){
                unreadable.push({
                    exposureId,
                    reason: 'The artifact has no storage cluster'
                });
                continue;
            }

            try{
                const buffer = await objectGatewayClient.getBuffer(
                    artifact.storageClusterId,
                    artifact.storageBucket,
                    artifact.objectName
                );

                totalBytes += buffer.byteLength;
                if(totalBytes > MAX_PANEL_TOTAL_BYTES){
                    unreadable.push({
                        exposureId,
                        reason: 'Panel documents for this frame exceed the size limit'
                    });
                    break;
                }

                panels.push(this.#parseDocument(buffer, exposureId));
            }catch(error){
                logger.warn(`Panel document unreadable analysisId=${analysis.id} exposureId=${exposureId}: ${String(error)}`);
                unreadable.push({
                    exposureId,
                    reason: error instanceof RuntimeError ? error.message : 'The panel document could not be read'
                });
            }
        }

        return {
            analysisId: analysis.id,
            timestep: input.timestep,
            panels,
            ...(unreadable.length > 0 ? { unreadable } : {})
        };
    }

    #parseDocument(buffer: Buffer, exposureId: string): PanelDocument{
        const parsed = JSON.parse(buffer.toString('utf8')) as Partial<PanelDocument>;

        if(parsed.version !== SUPPORTED_PANEL_DOCUMENT_VERSION){
            throw PluginErrors.ExposurePanelUnsupportedVersion(String(parsed.version));
        }

        if(!Array.isArray(parsed.blocks)){
            throw PluginErrors.ExposurePanelUnsupportedVersion();
        }

        const blocks = parsed.blocks.filter((block): block is ResolvedPanelBlock => {
            return Boolean(block) && PANEL_BLOCK_KINDS.has((block as ResolvedPanelBlock).kind);
        });

        return {
            version: SUPPORTED_PANEL_DOCUMENT_VERSION,
            exposureId: parsed.exposureId ?? exposureId,
            exposureName: parsed.exposureName ?? '',
            timestep: parsed.timestep ?? 0,
            ...(parsed.title ? { title: parsed.title } : {}),
            blocks
        };
    }

    async #requireTeamAnalysis(analysisId: string, teamId: string): Promise<AnalysisEntity> {
        const analysis = await AnalysisEntity.findOneBy({ id: analysisId });

        if (!analysis || analysis.team !== teamId) {
            throw AnalysisErrors.NotFound();
        }

        return analysis;
    }
}

export default new PluginExposureArtifactService();
