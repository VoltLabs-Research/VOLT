import { logger } from '@shared/logger';

import { buildObjectPath, resolveExporterEntries } from '@modules/plugin/services/exports/export-node-processor-shared';
import { exportAtomisticArtifact } from '@modules/plugin/services/exports/atomistic-exporter';
import { exportChartArtifact } from '@modules/plugin/services/exports/chart-exporter';
import { exportConfigurationArtifact } from '@modules/plugin/services/exports/configuration-exporter';
import { exportBondArtifact, exportLineArtifact } from '@modules/plugin/services/exports/tube-artifact-exporter';
import { exportMeshArtifact } from '@modules/plugin/services/exports/mesh-exporter';
import { exportPanelArtifact } from '@modules/plugin/services/exports/panel-exporter';
import type {
    AtomisticExportData,
    AtomisticExportOptions,
    BondExportData,
    BondExportOptions,
    ChartExportOptions,
    ConfigurationExportFormat,
    ConfigurationExporterOptions,
    ExportExecutionInput,
    LineExportData,
    LineExportOptions,
    MeshExportOptions,
    MeshInput,
    OctreeExportOptions
} from '@modules/plugin/services/exports/export-node-processor-types';
import type { IPanelExportOptions } from '@volt/contracts/modules/plugin/panel';
import type { JsonObject } from '@shared/contracts/types/json';
import { isRecord } from '@shared/utilities/is-record';
import { Exporter, WorkflowExportType } from '@volt/contracts/modules/plugin/enums';

const CHART_TYPES: ReadonlySet<string> = new Set<ChartExportOptions['chartType']>(['line', 'bar', 'scatter', 'area']);
const CONFIGURATION_FORMATS: ReadonlySet<string> = new Set<ConfigurationExportFormat>([
    WorkflowExportType.LAMMPS_DUMP,
    WorkflowExportType.LAMMPS_DATA,
    WorkflowExportType.EXTXYZ,
    WorkflowExportType.POSCAR,
    WorkflowExportType.CIF
]);

type NarrowedOptions<TOptions> = Record<string, unknown> & TOptions;

const isConfigurationExporterOptions = (
    options: Record<string, unknown>
): options is NarrowedOptions<ConfigurationExporterOptions> => (
    typeof options.format === 'string'
    && CONFIGURATION_FORMATS.has(options.format)
    && Boolean(options.columnMapping)
);

const isChartExportOptions = (
    options: Record<string, unknown>
): options is NarrowedOptions<ChartExportOptions> => (
    typeof options.chartType === 'string' && CHART_TYPES.has(options.chartType)
);

const isPanelExportOptions = (
    options: Record<string, unknown>
): options is NarrowedOptions<IPanelExportOptions> => (
    Array.isArray(options.blocks)
    && options.blocks.length > 0
    && options.blocks.every((block) => isRecord(block) && typeof block.kind === 'string')
);

const isEnabledOctreeOptions = (value: unknown): value is OctreeExportOptions =>
    isRecord(value) && value.enabled === true;

const exportContext = (input: ExportExecutionInput, exporter: Exporter) => ({
    analysisId: input.executionData.analysisId,
    exposure: input.exposure.name,
    exposureId: input.exposure.nodeId,
    timestep: input.timestep,
    exporter
});

const runEntries = async <TExportData>(
    input: ExportExecutionInput,
    exporter: Exporter,
    type: string,
    run: (exportData: TExportData, objectPath: string) => Promise<boolean>
): Promise<boolean> => {
    const entries = resolveExporterEntries(input.decodedPayload, exporter);
    if (entries.length === 0) {
        logger.warn(
            exportContext(input, exporter),
            'Export node produced nothing: payload carries no data for this exporter'
        );
        return false;
    }

    let produced = false;
    for (const { exportData, arrayIndex } of entries) {
        const objectPath = buildObjectPath(input, exporter, type, arrayIndex);
        if (await run(exportData as TExportData, objectPath)) {
            produced = true;
            continue;
        }

        logger.warn(
            {
                ...exportContext(input, exporter),
                arrayIndex
            },
            'Export node entry produced nothing: exporter found no exportable data'
        );
    }

    return produced;
};

export const processExportNode = async (input: ExportExecutionInput): Promise<boolean> => {
    const exportConfig = input.exposure.export;
    if (!exportConfig) {
        return false;
    }

    const ownerClusterId = input.storageClusterId;
    if (!ownerClusterId) {
        throw new Error(`Missing storage owner cluster for analysis export ${input.executionData.analysisId}`);
    }

    const options = (exportConfig.options ?? {}) as Record<string, unknown>;
    const exporter = exportConfig.exporter;

    switch (exporter) {
        case Exporter.CHART: {
            if (!isChartExportOptions(options)) {
                logger.warn(exportContext(input, exporter), 'ChartExporter: invalid or missing options');
                return false;
            }

            return runEntries<JsonObject>(input, exporter, exportConfig.type, (exportData, objectPath) => (
                exportChartArtifact({
                    ...input,
                    decodedPayload: exportData
                }, objectPath, ownerClusterId, options)
            ));
        }
        case Exporter.PANEL: {
            if (!isPanelExportOptions(options)) {
                logger.warn(exportContext(input, exporter), 'PanelExporter: options declare no usable blocks');
                return false;
            }

            return runEntries<JsonObject>(input, exporter, exportConfig.type, (exportData, objectPath) => (
                exportPanelArtifact(input, exportData, objectPath, ownerClusterId, options)
            ));
        }
        case Exporter.ATOMISTIC: {
            const octreeOptions = isEnabledOctreeOptions(options.octree) ? options.octree : undefined;
            return runEntries<AtomisticExportData>(input, exporter, exportConfig.type, (exportData, objectPath) => (
                exportAtomisticArtifact(
                    input,
                    exportData,
                    objectPath,
                    ownerClusterId,
                    octreeOptions,
                    options as AtomisticExportOptions
                )
            ));
        }
        case Exporter.MESH:
            return runEntries<MeshInput>(input, exporter, exportConfig.type, (exportData, objectPath) => (
                exportMeshArtifact(input, exportData, objectPath, ownerClusterId, options as MeshExportOptions)
            ));
        case Exporter.LINE:
            return runEntries<LineExportData>(input, exporter, exportConfig.type, (exportData, objectPath) => (
                exportLineArtifact(input, exportData, objectPath, ownerClusterId, options as LineExportOptions)
            ));
        case Exporter.BOND:
            return runEntries<BondExportData>(input, exporter, exportConfig.type, (exportData, objectPath) => (
                exportBondArtifact(input, exportData, objectPath, ownerClusterId, options as BondExportOptions)
            ));
        case Exporter.CONFIGURATION: {
            if (!isConfigurationExporterOptions(options)) {
                logger.warn(exportContext(input, exporter), 'ConfigurationExporter: invalid or missing options');
                return false;
            }
            const objectPath = buildObjectPath(input, exporter, exportConfig.type, undefined);
            await exportConfigurationArtifact(input, options, objectPath, ownerClusterId);
            return true;
        }
        default:
            logger.warn(`Unsupported export node exporter on daemon: exporter=${exporter}`);
            return false;
    }
};
