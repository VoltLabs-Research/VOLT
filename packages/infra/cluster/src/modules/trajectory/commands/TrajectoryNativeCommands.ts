import { getGlbExporter } from '@modules/trajectory/services/glb/GlbExporter';
import { getTrajectoryParser, readColumnarAtomIds } from '@modules/trajectory/services/parsing/TrajectoryParser';
import { getPluginPropertyStore } from '@modules/plugin/services/ParquetPluginPropertyStore';
import { getFilterEvaluator } from '@modules/trajectory/services/FilterEvaluator';
import { Command, commandGroupFactory } from '@shared/commands/command';
import ApplicationError from '@shared/errors/ApplicationError';
import { ErrorCodes } from '@core/constants/error-codes';
import type { GlbExporter } from '@modules/trajectory/services/glb/GlbExporter';
import type {
    AtomsPageInput,
    PropertyStatsInput,
    TrajectoryParser,
    UniqueValuesInput
} from '@modules/trajectory/services/parsing/TrajectoryParser';
import type { PluginPropertyStore } from '@modules/plugin/services/properties/PluginPropertyStore';
import type {
    ExportColoredModelInput,
    ExportParticleFilterModelInput,
    FilterEvaluator,
    PreviewFilterInput
} from '@modules/trajectory/services/FilterEvaluator';
import type { TrajectoryFrameLookupInput } from '@shared/contracts/types/trajectory-frame-store';
import { DaemonCommand } from '@volt/contracts/modules/cluster/daemon-commands';
import { isColumnarAtomsPage } from '@volt/contracts/modules/trajectory/daemon';

interface AtomsCommandInput extends AtomsPageInput {
    analysisId?: string;
}

export class TrajectoryNativeCommands {
    constructor(
        private readonly glbExporter: GlbExporter,
        private readonly trajectoryParser: TrajectoryParser,
        private readonly pluginPropertyStore: PluginPropertyStore,
        private readonly filterEvaluator: FilterEvaluator
    ) {}

    @Command(DaemonCommand.TrajectoryNativeMetadata)
    metadata(payload: TrajectoryFrameLookupInput) {
        return this.trajectoryParser.getTrajectoryMetadata(payload);
    }

    @Command(DaemonCommand.TrajectoryNativePropertyStats)
    propertyStats(payload: PropertyStatsInput) {
        return this.trajectoryParser.getPropertyStats(payload);
    }

    @Command(DaemonCommand.TrajectoryNativeUniqueValues)
    uniqueValues(payload: UniqueValuesInput) {
        return this.trajectoryParser.getUniqueValues(payload);
    }

    @Command(DaemonCommand.TrajectoryNativeAtoms)
    async atoms(payload: AtomsCommandInput) {
        const nativeResult = await this.trajectoryParser.getAtomsPage(payload);
        if (!payload.analysisId) {
            return nativeResult;
        }

        if (!payload.ownerClusterId) {
            throw ApplicationError.badRequest(
                ErrorCodes.TRAJECTORY_OWNER_CLUSTER_REQUIRED,
                `ownerClusterId is required to load per-atom analysis data for trajectory ${payload.trajectoryId}`
            );
        }

        const atomIds = new Set<number>(isColumnarAtomsPage(nativeResult)
            ? readColumnarAtomIds(nativeResult)
            : nativeResult.atoms.map((atom) => atom.id));
        const analysisResult = await this.pluginPropertyStore.getAnalysisAllPerAtomData({
            trajectoryId: payload.trajectoryId,
            analysisId: payload.analysisId,
            timestep: payload.timestep,
            atomIds,
            ownerClusterId: payload.ownerClusterId
        });

        return {
            ...nativeResult,
            analysisPropertyNames: analysisResult.propertyNames,
            analysisAtoms: analysisResult.atoms
        };
    }

    @Command(DaemonCommand.TrajectoryNativeFilterPreview)
    filterPreview(payload: PreviewFilterInput) {
        return this.filterEvaluator.previewFilter(payload);
    }

    @Command(DaemonCommand.TrajectoryNativeColorModel)
    colorModel(payload: ExportColoredModelInput) {
        return this.filterEvaluator.exportColoredModel(payload);
    }

    @Command(DaemonCommand.TrajectoryNativeParticleFilterModel)
    particleFilterModel(payload: ExportParticleFilterModelInput) {
        return this.filterEvaluator.exportParticleFilterModel(payload);
    }
}

export const getTrajectoryNativeCommands = commandGroupFactory(TrajectoryNativeCommands, () => new TrajectoryNativeCommands(getGlbExporter(), getTrajectoryParser(), getPluginPropertyStore(), getFilterEvaluator()));
