import type { TeamClusterServiceExposure } from '@voltstack/daemon-cluster-client';

class TeamClusterExposureRegistryService {
    // Keyed by exposure id within each cluster, so an id announced twice keeps its last exposure.
    readonly #exposuresByTeamClusterId = new Map<string, Map<string, TeamClusterServiceExposure>>();

    replaceTeamClusterExposures(teamClusterId: string, exposures: TeamClusterServiceExposure[]): void {
        this.#exposuresByTeamClusterId.set(
            teamClusterId,
            new Map(exposures.map((exposure) => [exposure.id, exposure]))
        );
    }

    clearTeamCluster(teamClusterId: string): void {
        this.#exposuresByTeamClusterId.delete(teamClusterId);
    }

    listTeamClusterExposures(teamClusterId: string): TeamClusterServiceExposure[] {
        return [...this.#exposuresByTeamClusterId.get(teamClusterId)?.values() ?? []];
    }
}

export default new TeamClusterExposureRegistryService();
