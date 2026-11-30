import { RuntimeError } from '@pollium/readable/app/errors';
import {
    HARD_STORAGE_LIMIT_PCT,
    SOFT_STORAGE_ASSIGNMENT_PENALTY,
    SOFT_STORAGE_LIMIT_PCT
} from '@shared/utilities/cluster-storage-policy';
import { TeamClusterStatus } from '@volt/contracts/modules/cluster/domain';
import type { SystemMetrics } from '@modules/system/services/SystemMetrics';
import systemMetricsRepository from '@modules/system/services/SystemMetricsRepository';
import TeamClusterEntity from '@modules/cluster/models/TeamCluster';
import type { TeamCluster } from '@modules/cluster/contracts/team-cluster';
import { findTeamClusterByIdWithSensitiveData, toTeamClusterLike } from '@modules/cluster/contracts/team-cluster';
import { TeamClusterErrors } from '@volt/contracts/modules/cluster/errors';


type SelectionCapability = 'compute' | 'storage';
type SelectionTarget = SelectionCapability | 'connected';

const NETWORK_USAGE_SATURATION_KBPS = 25_000;
const HARD_STORAGE_ASSIGNMENT_PENALTY = 100;

const REMOTE_PEER_PENALTY = {
    compute: 20,
    storage: 8
} as const satisfies Record<SelectionCapability, number>;

const NO_CANDIDATE_ERRORS = {
    storage: TeamClusterErrors.StorageClusterRequired,
    compute: TeamClusterErrors.ComputeClusterRequired,
    connected: TeamClusterErrors.ConnectedClusterRequired
} as const satisfies Record<SelectionTarget, () => RuntimeError>;

const CAPABILITY_MISMATCH_ERRORS = {
    storage: TeamClusterErrors.StorageCapabilityRequired,
    compute: TeamClusterErrors.ComputeCapabilityRequired
} as const satisfies Record<SelectionCapability, () => RuntimeError>;

const clampPercent = (value: number): number => Math.min(100, Math.max(0, value));

const normalizePercent = (value: number | undefined): number => clampPercent(value ?? 50);

const normalizeNetworkUsage = (metrics: SystemMetrics | null): number => metrics
    ? clampPercent((metrics.network.total / NETWORK_USAGE_SATURATION_KBPS) * 100)
    : 50;

const acceptsCapability = (cluster: TeamCluster, capability: SelectionCapability): boolean => capability === 'storage'
    ? cluster.effectiveCapabilities.acceptsStorageWrites
    : cluster.effectiveCapabilities.acceptsComputeJobs;

const scoreCluster = (
    target: SelectionTarget,
    cluster: TeamCluster,
    metrics: SystemMetrics | null,
    preferredPeerClusterId?: string
): number => {
    const diskUsage = normalizePercent(metrics?.disk.usagePercent);

    let score = 100
        - (normalizePercent(metrics?.cpu.usage) * 0.45)
        - (normalizePercent(metrics?.memory.usagePercent) * 0.30)
        - (diskUsage * 0.15)
        - (normalizeNetworkUsage(metrics) * 0.10);

    if (target !== 'connected' && preferredPeerClusterId && preferredPeerClusterId !== cluster._id) {
        score -= REMOTE_PEER_PENALTY[target];
    }

    if (target === 'storage' && diskUsage >= SOFT_STORAGE_LIMIT_PCT) {
        score -= SOFT_STORAGE_ASSIGNMENT_PENALTY;
    }

    if (target === 'storage' && diskUsage >= HARD_STORAGE_LIMIT_PCT) {
        score -= HARD_STORAGE_ASSIGNMENT_PENALTY;
    }

    return score;
};

class TeamClusterSelectionService {
    async resolveConnectedClusterId(teamId: string, requestedTeamClusterId?: string): Promise<string> {
        return this.#resolveClusterId('connected', teamId, requestedTeamClusterId);
    }

    async resolveComputeClusterId(teamId: string, requestedTeamClusterId?: string, preferredStorageClusterId?: string): Promise<string> {
        return this.#resolveClusterId('compute', teamId, requestedTeamClusterId, preferredStorageClusterId);
    }

    async resolveStorageClusterId(teamId: string, requestedTeamClusterId?: string, preferredComputeClusterId?: string): Promise<string> {
        return this.#resolveClusterId('storage', teamId, requestedTeamClusterId, preferredComputeClusterId);
    }

    async resolveClusterPlatform(teamClusterId: string): Promise<string | null> {
        const teamCluster = await findTeamClusterByIdWithSensitiveData(teamClusterId);
        return teamCluster?.props.hostCapabilities?.platform ?? null;
    }

    async #resolveClusterId(
        target: SelectionTarget,
        teamId: string,
        requestedTeamClusterId?: string,
        preferredPeerClusterId?: string
    ): Promise<string> {
        const requestedCluster = requestedTeamClusterId
            ? await this.#requireTeamOwnedCluster(teamId, requestedTeamClusterId)
            : null;

        if (requestedCluster) {
            if (requestedCluster.props.status !== TeamClusterStatus.Connected) {
                throw NO_CANDIDATE_ERRORS[target]();
            }

            if (target !== 'connected' && !acceptsCapability(requestedCluster, target)) {
                throw CAPABILITY_MISMATCH_ERRORS[target]();
            }

            return requestedCluster._id;
        }

        const connectedClusters = await this.#listConnectedClusters(teamId);
        const candidates = target === 'connected'
            ? connectedClusters
            : connectedClusters.filter((cluster) => acceptsCapability(cluster, target));
        if (!candidates.length) {
            throw NO_CANDIDATE_ERRORS[target]();
        }

        return this.#pickBestClusterId(target, candidates, preferredPeerClusterId);
    }

    async #requireTeamOwnedCluster(teamId: string, requestedTeamClusterId: string): Promise<TeamCluster> {
        const requestedCluster = await findTeamClusterByIdWithSensitiveData(requestedTeamClusterId);
        if (!requestedCluster || requestedCluster.props.team !== teamId) {
            throw TeamClusterErrors.NotFound();
        }

        return requestedCluster;
    }

    async #listConnectedClusters(teamId: string): Promise<TeamCluster[]> {
        const entities = await TeamClusterEntity.find({
            where: {
                team: teamId,
                status: TeamClusterStatus.Connected
            },
            order: { createdAt: 'ASC' }
        });

        return entities.map(toTeamClusterLike);
    }

    async #pickBestClusterId(target: SelectionTarget, candidates: TeamCluster[], preferredPeerClusterId?: string): Promise<string> {
        const scoredCandidates = await Promise.all(candidates.map(async (cluster) => {
            const metrics = await systemMetricsRepository.getLatestByClusterId(cluster._id);
            return {
                cluster,
                metrics,
                score: scoreCluster(target, cluster, metrics, preferredPeerClusterId)
            };
        }));

        scoredCandidates.sort((left, right) => {
            if (right.score !== left.score) {
                return right.score - left.score;
            }

            const metricsRank = Number(Boolean(right.metrics)) - Number(Boolean(left.metrics));
            if (metricsRank !== 0) {
                return metricsRank;
            }

            return left.cluster.props.createdAt.getTime() - right.cluster.props.createdAt.getTime();
        });

        return scoredCandidates[0].cluster._id;
    }
}

export default new TeamClusterSelectionService();
