import fs from 'node:fs/promises';
import { DAEMON_PATHS } from '@core/config/paths';
import { logger } from '@shared/logger';
import { shareInFlight } from '@shared/utilities/share-in-flight';
import { downloadSignedObject } from '@shared/storage/download-signed-object';
import type { ClusterObjectStore } from '@shared/contracts/types/cluster-object-store';
import { toPluginExposureParquetObjectKey } from '@shared/storage/storage-codec';
import type {
    PluginModifierAnalysisRequest,
    PluginPropertyNamesRequest
} from '@modules/plugin/services/properties/PluginPropertyStore';
import { sweepPluginParquetCache } from '@modules/plugin/services/properties/parquet-cache-eviction';
import { TEAM_CLUSTER_OBJECT_STORE_BUCKET } from '@voltstack/daemon-cluster-client';


const pluginAnalysisPrefix = (trajectoryId: string, analysisId: string): string =>
    `plugins/trajectory-${trajectoryId}/analysis-${analysisId}/`;

export const extractExposureId = (
    trajectoryId: string,
    analysisId: string,
    objectKey: string
): string | null => {
    const prefix = pluginAnalysisPrefix(trajectoryId, analysisId);
    if (!objectKey.startsWith(prefix)) return null;
    const relativePath = objectKey.slice(prefix.length);
    const slashIndex = relativePath.indexOf('/');
    return slashIndex > 0 ? relativePath.slice(0, slashIndex) : null;
};

export class ExposureParquetCache {
    private readonly downloadsInFlight = new Map<string, Promise<string>>();

    public constructor(private readonly objectStore: ClusterObjectStore) {}

    public async resolveExposureFile(request: PluginModifierAnalysisRequest): Promise<string> {
        const atomsKey = toPluginExposureParquetObjectKey(
            request.trajectoryId,
            request.analysisId,
            request.exposureId,
            request.timestep,
            'atoms'
        );
        try {
            return await this.resolveObject(request.ownerClusterId, atomsKey);
        } catch {
            const linesKey = toPluginExposureParquetObjectKey(
                request.trajectoryId,
                request.analysisId,
                request.exposureId,
                request.timestep,
                'lines'
            );
            return this.resolveObject(request.ownerClusterId, linesKey);
        }
    }

    public async resolveAnyExposureFile(request: PluginPropertyNamesRequest): Promise<string | null> {
        const prefix = `${pluginAnalysisPrefix(request.trajectoryId, request.analysisId)}${request.exposureId}/`;
        const keys = await this.listObjectKeys(request.ownerClusterId, prefix);
        const objectKey = keys.find((key) => key.endsWith('.parquet'));
        if (!objectKey) return null;
        return this.resolveObject(request.ownerClusterId, objectKey);
    }

    public listAnalysisObjectKeys(
        ownerClusterId: string,
        trajectoryId: string,
        analysisId: string
    ): Promise<string[]> {
        return this.listObjectKeys(ownerClusterId, pluginAnalysisPrefix(trajectoryId, analysisId));
    }

    public invalidate(ownerClusterId: string, objectKey: string): void {
        this.downloadsInFlight.delete(`${ownerClusterId}::${objectKey}`);
    }

    private async listObjectKeys(ownerClusterId: string, prefix: string): Promise<string[]> {
        const keys: string[] = [];
        let cursor: string | undefined;

        do {
            const page = await this.objectStore.list(ownerClusterId, {
                bucket: TEAM_CLUSTER_OBJECT_STORE_BUCKET.Plugins,
                prefix,
                cursor,
                limit: 200
            });
            keys.push(...page.keys);
            cursor = page.nextCursor;
        } while (cursor);

        return keys;
    }

    private resolveObject(ownerClusterId: string, objectKey: string): Promise<string> {
        return shareInFlight(this.downloadsInFlight, `${ownerClusterId}::${objectKey}`, async () => {
            const { filePath, reused } = await downloadSignedObject({
                objectStore: this.objectStore,
                ownerClusterId,
                bucket: TEAM_CLUSTER_OBJECT_STORE_BUCKET.Plugins,
                objectKey,
                directory: DAEMON_PATHS.pluginParquetCache,
                extension: '.parquet'
            });
            if (reused) {
                // The eviction sweep drops the least recently touched files first.
                const touchedAt = new Date();
                await fs.utimes(filePath, touchedAt, touchedAt).catch(() => {});
            } else {
                logger.debug(`@plugin-property-store: cached ${objectKey} at ${filePath}`);
            }
            void sweepPluginParquetCache();
            return filePath;
        });
    }
}
