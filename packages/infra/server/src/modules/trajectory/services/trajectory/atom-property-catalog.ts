import { normalizeAnalysisId } from '@modules/trajectory/services/trajectory/TrajectoryAnalysis';
import atomPropertiesService from '@modules/trajectory/services/trajectory/AtomPropertiesService';
import { buildTrajectoryDumpObjectName } from '@modules/trajectory/services/trajectory/TrajectoryStoragePaths';
import trajectoryNativeDaemonService, {
    resolveTrajectoryNativeClusterContext
} from '@modules/trajectory/services/native/TrajectoryNativeDaemonService';
import { requireTimestep } from '@modules/trajectory/services/trajectory/require-timestep';
import type { ExposureAtomConfig } from '@modules/trajectory/services/trajectory/exposure-atom-properties';
import type { TrajectoryExposureScope } from '@modules/trajectory/services/TrajectoryServiceTypes';
import { TrajectoryErrors } from '@volt/contracts/modules/trajectory/errors';

export interface AtomPropertyCatalog {
    dumpHeaders: string[];
    // Exposures that publish no per-atom properties are dropped: there is nothing to pick from them.
    exposures: ExposureAtomConfig[];
}

export const loadAtomPropertyCatalog = async (input: TrajectoryExposureScope): Promise<AtomPropertyCatalog> => {
    const { trajectoryId, analysisId } = input;
    const timestep = requireTimestep(input.timestep);
    const resolvedAnalysisId = normalizeAnalysisId(analysisId);
    const clusterContext = await resolveTrajectoryNativeClusterContext(trajectoryId);

    if (!clusterContext) {
        throw TrajectoryErrors.StorageClusterRequired();
    }

    const metadata = await trajectoryNativeDaemonService.getTrajectoryMetadata({
        teamClusterId: clusterContext.computeClusterId,
        trajectoryId,
        timestep: Number(timestep),
        objectKey: buildTrajectoryDumpObjectName(trajectoryId, timestep),
        ownerClusterId: clusterContext.storageClusterId
    });

    const exposures = resolvedAnalysisId
        ? await atomPropertiesService.getAnalysisExposureAtomConfigs(resolvedAnalysisId, String(timestep))
        : [];

    return {
        dumpHeaders: metadata.headers,
        exposures: exposures.filter((config) => config.perAtomProperties.length > 0)
    };
};
