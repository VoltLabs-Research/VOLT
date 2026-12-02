import { normalizeAnalysisId } from '@modules/trajectory/services/trajectory/TrajectoryAnalysis';
import atomPropertiesService from '@modules/trajectory/services/trajectory/AtomPropertiesService';
import trajectoryNativeDaemonService, {
    resolveTrajectoryDumpRequest
} from '@modules/trajectory/services/native/TrajectoryNativeDaemonService';
import { requireTimestep } from '@modules/trajectory/services/trajectory/require-timestep';
import type { ExposureAtomConfig } from '@modules/trajectory/services/trajectory/exposure-atom-properties';
import type { TrajectoryExposureScope } from '@modules/trajectory/services/TrajectoryServiceTypes';

export interface AtomPropertyCatalog {
    dumpHeaders: string[];
    // Exposures that publish no per-atom properties are dropped: there is nothing to pick from them.
    exposures: ExposureAtomConfig[];
}

export const loadAtomPropertyCatalog = async (input: TrajectoryExposureScope): Promise<AtomPropertyCatalog> => {
    const { trajectoryId, analysisId } = input;
    const timestep = requireTimestep(input.timestep);
    const resolvedAnalysisId = normalizeAnalysisId(analysisId);
    const metadata = await trajectoryNativeDaemonService.getTrajectoryMetadata(
        await resolveTrajectoryDumpRequest(trajectoryId, timestep)
    );

    const exposures = resolvedAnalysisId
        ? await atomPropertiesService.getAnalysisExposureAtomConfigs(resolvedAnalysisId, String(timestep))
        : [];

    return {
        dumpHeaders: metadata.headers,
        exposures: exposures.filter((config) => config.perAtomProperties.length > 0)
    };
};
