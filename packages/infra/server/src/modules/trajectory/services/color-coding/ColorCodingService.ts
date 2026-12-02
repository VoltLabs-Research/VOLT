import type { SceneArtifactParams } from '@volt/contracts/modules/trajectory/domain';
import {
    recordSceneArtifact,
    resolveSceneArtifactExecutionContext
} from '@modules/trajectory/services/SceneArtifactService';
import { normalizeAnalysisId } from '@modules/trajectory/services/trajectory/TrajectoryAnalysis';
import { formatValueForPath } from '@shared/utilities/format-value';

import Trajectory from '@modules/trajectory/models/Trajectory';
import atomPropertiesService from '@modules/trajectory/services/trajectory/AtomPropertiesService';
import trajectoryNativeDaemonService, {
    resolveTrajectoryDumpRequest
} from '@modules/trajectory/services/native/TrajectoryNativeDaemonService';
import { buildSceneModelPrefix } from '@modules/trajectory/services/trajectory/TrajectoryStoragePaths';
import { requireTimestep } from '@modules/trajectory/services/trajectory/require-timestep';
import { loadAtomPropertyCatalog } from '@modules/trajectory/services/trajectory/atom-property-catalog';
import type {
    CreateColoredModelInput,
    GetColorCodingStatsInput,
    TrajectoryExposureScope
} from '@modules/trajectory/services/TrajectoryServiceTypes';
import { ColorCodingErrors, TrajectoryErrors } from '@volt/contracts/modules/trajectory/errors';
import { MODEL_OBJECT_SUFFIX } from '@shared/utilities/model-stream';
import type { RawResponse } from '@pollium/readable/http/responses';

interface ColorCodingObjectNameParams{
    trajectoryId: string;
    analysisSegment?: string;
    timestep: string | number;
    exposureId?: string;
    property: string;
    startValue: number;
    endValue: number;
    gradient: string;
}

const buildColorCodingObjectName = ({
    trajectoryId,
    analysisSegment,
    timestep,
    exposureId,
    property,
    startValue,
    endValue,
    gradient
}: ColorCodingObjectNameParams): string => {
    const formattedStart = formatValueForPath(startValue);
    const formattedEnd = formatValueForPath(endValue);
    return `${buildSceneModelPrefix(trajectoryId, analysisSegment, timestep)}/color-coding/${exposureId || 'base'}/${property}/${formattedStart}-${formattedEnd}/${gradient}${MODEL_OBJECT_SUFFIX}`;
};

class ColorCodingService {
    async getProperties(input: TrajectoryExposureScope): Promise<{
        base: string[];
        modifiers: Record<string, string[]>;
        modifierTypes: Record<string, Record<string, 'number' | 'string'>>;
    }> {
        const { dumpHeaders, exposures } = await loadAtomPropertyCatalog(input);
        const modifierProps: Record<string, string[]> = {};
        const modifierTypes: Record<string, Record<string, 'number' | 'string'>> = {};
        for (const config of exposures) {
            modifierProps[config.exposureId] = config.perAtomProperties;
            modifierTypes[config.exposureId] = config.perAtomPropertyTypes;
        }

        return {
            base: dumpHeaders,
            modifiers: modifierProps,
            modifierTypes
        };
    }

    async getStats(input: GetColorCodingStatsInput): Promise<{ min: number; max: number }> {
        const { trajectoryId, property, type, analysisId, exposureId } = input;
        const timestep = requireTimestep(input.timestep);
        const resolvedAnalysisId = normalizeAnalysisId(analysisId);
        let min = Infinity;
        let max = -Infinity;

        if (type === 'modifier') {
            if (!exposureId || !resolvedAnalysisId) {
                throw ColorCodingErrors.MissingParams();
            }

            await atomPropertiesService.assertExposurePublishesProperty(
                resolvedAnalysisId,
                exposureId,
                String(timestep),
                property
            );
            const stats = await atomPropertiesService.getModifierStats(
                trajectoryId,
                resolvedAnalysisId,
                exposureId,
                String(timestep),
                property
            );
            if (stats) {
                min = stats.min;
                max = stats.max;
            }
        } else {
            const dumpRequest = await resolveTrajectoryDumpRequest(trajectoryId, timestep);
            const metadata = await trajectoryNativeDaemonService.getTrajectoryMetadata(dumpRequest);

            if (metadata.headers.includes(property.toLowerCase())) {
                const stats = await trajectoryNativeDaemonService.getPropertyStats({
                    ...dumpRequest,
                    property
                });
                if (stats) {
                    return {
                        min: stats.min,
                        max: stats.max
                    };
                }
            }
        }

        if (min === Infinity) min = 0;
        if (max === -Infinity) max = 0;

        return {
            min,
            max
        };
    }

    async createColoredModel(input: CreateColoredModelInput): Promise<string> {
        const { trajectoryId, timestep, property, startValue, endValue, gradient, analysisId, exposureId } = input;
        const resolvedAnalysisId = normalizeAnalysisId(analysisId);
        const objectName = buildColorCodingObjectName({
            trajectoryId,
            analysisSegment: resolvedAnalysisId,
            timestep,
            exposureId,
            property,
            startValue,
            endValue,
            gradient
        });
        const {
            computeClusterId,
            storageClusterId
        } = await resolveSceneArtifactExecutionContext({
            trajectoryId,
            timestep: String(timestep),
            analysisId: resolvedAnalysisId
        });

        const modifierSource = exposureId && resolvedAnalysisId
            ? {
                analysisId: resolvedAnalysisId,
                exposureId
            }
            : undefined;

        if (modifierSource) {
            await atomPropertiesService.assertExposurePublishesProperty(
                modifierSource.analysisId,
                modifierSource.exposureId,
                String(timestep),
                property
            );
        }

        await trajectoryNativeDaemonService.exportColoredModel({
            teamClusterId: computeClusterId,
            trajectoryId,
            timestep: Number(timestep),
            property,
            startValue,
            endValue,
            gradient,
            objectKey: objectName,
            ownerClusterId: storageClusterId,
            ...(modifierSource ?? {})
        });

        await recordSceneArtifact({
            trajectory: trajectoryId,
            storageClusterId,
            analysis: resolvedAnalysisId,
            sourceType: 'color-coding',
            timestep: Number(timestep),
            objectName,
            params: {
                property,
                startValue,
                endValue,
                gradient,
                exposureId
            } as SceneArtifactParams,
            displayName: `CC · ${property} · [${startValue}, ${endValue}] · ${gradient} · t=${timestep}`,
            metadata: {
                analysisId: resolvedAnalysisId || null,
                exposureId: exposureId || null
            }
        });

        return objectName;
    }

    async getModelStreamResponse(input: CreateColoredModelInput): Promise<RawResponse> {
        const { trajectoryId, timestep, property, startValue, endValue, gradient, analysisId, exposureId } = input;
        const trajectory = await Trajectory.findOneBy({ id: trajectoryId });

        if (!trajectory) {
            throw TrajectoryErrors.StorageClusterRequired();
        }

        const objectName = buildColorCodingObjectName({
            trajectoryId,
            analysisSegment: normalizeAnalysisId(analysisId),
            timestep,
            exposureId,
            property,
            startValue,
            endValue,
            gradient
        });

        return trajectoryNativeDaemonService.getModelStream(trajectory.storageClusterId, objectName);
    }
}

export default new ColorCodingService();
