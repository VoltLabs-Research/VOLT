import systemMetricsRepository from '@modules/system/services/SystemMetricsRepository';

import { toTeamClusterView, type TeamClusterView } from '@modules/cluster/services/team-cluster/TeamClusterView';
import TeamClusterEntity from '@modules/cluster/models/TeamCluster';
import { toTeamClusterLike, type TeamCluster } from '@modules/cluster/contracts/team-cluster';
import {
    TeamClusterStatus,
    type TeamClusterHostCapabilities,
    type TeamClusterRuntimeRoleConfig
} from '@volt/contracts/modules/cluster/domain';
import {
    HEARTBEAT_LOCKED_STATUSES,
    isTeamClusterTransitionAllowed
} from '@modules/cluster/services/team-cluster/team-cluster-status-transitions';
import { toSystemMetricsFromHeartbeat } from '@modules/cluster/services/team-cluster/team-cluster-heartbeat-metrics';
import {
    emitTeamClusterLifecycleDeletion,
    emitTeamClusterLifecycleUpdate,
    emitTeamClusterMetricsUpdate
} from '@modules/cluster/services/team-cluster/TeamClusterLifecycleEvents';
import daemonCredentialGuard from '@modules/cluster/services/daemon/DaemonCredentialGuard';
import logger from '@shared/logger';
import { In, LessThan } from 'typeorm';
import type { FindOptionsWhere } from 'typeorm';
import type { TeamClusterDaemonHeartbeatMetrics } from '@voltstack/daemon-cluster-client';
import { TeamClusterErrors } from '@volt/contracts/modules/cluster/errors';

interface TeamClusterLifecycleUpdatePreconditions {
    allowedCurrentStatuses?: TeamClusterStatus[];
    requireUpdatedBefore?: Date;
    requireHeartbeatBefore?: Date;
}

interface TeamClusterLifecycleUpdate {
    status: TeamClusterStatus;
    installedVersion?: string;
    lastHeartbeatAt?: Date | null;
    lastDisconnectAt?: Date | null;
    clearEnrollmentToken?: boolean;
    roleConfig?: TeamClusterRuntimeRoleConfig;
    hostCapabilities?: TeamClusterHostCapabilities;
}

export interface RecordHeartbeatInput {
    teamClusterId: string;
    installedVersion?: string;
    roleConfig?: TeamClusterRuntimeRoleConfig;
    metrics?: TeamClusterDaemonHeartbeatMetrics;
    hostCapabilities?: TeamClusterHostCapabilities;
}

interface PersistLifecycleUpdateOutcome {
    applied: boolean;
    teamCluster: TeamCluster;
}

// The statuses a live daemon holds a cluster in; a daemon going quiet in any of them leaves the
// disconnect evidence that deletion and the web app read.
const DAEMON_LIVE_STATUSES = [TeamClusterStatus.Connected, ...HEARTBEAT_LOCKED_STATUSES];

const countFinalizedTeamClusters = async (
    teamClusters: TeamCluster[],
    finalize: (teamCluster: TeamCluster) => Promise<boolean>
): Promise<number> => {
    const outcomes = await Promise.all(teamClusters.map(finalize));
    return outcomes.filter(Boolean).length;
};

class TeamClusterLifecycleService {
    async processHealthcheck(teamClusterId: string, enrollmentToken: string, installedVersion?: string): Promise<{
        teamCluster: TeamClusterView;
        daemonPassword: string;
    }> {
        const teamCluster = await daemonCredentialGuard.requireByEnrollment(teamClusterId, enrollmentToken);
        const daemonPassword = await daemonCredentialGuard.getDecryptedDaemonPassword(teamCluster);
        const updatedTeamCluster = await this.persistLifecycleUpdate(teamCluster, {
            status: TeamClusterStatus.HealthcheckReceived,
            installedVersion,
            clearEnrollmentToken: true
        }, {
            allowedCurrentStatuses: [teamCluster.props.status]
        });

        return {
            teamCluster: toTeamClusterView(updatedTeamCluster),
            daemonPassword
        };
    }

    async updateLifecycleStatus(
        teamClusterId: string,
        status: TeamClusterStatus,
        installedVersion?: string
    ): Promise<TeamClusterView> {
        const teamCluster = await this.requireTeamClusterById(teamClusterId);

        const updatedTeamCluster = await this.persistLifecycleUpdate(teamCluster, {
            status,
            installedVersion,
            lastDisconnectAt: status === TeamClusterStatus.Disconnected ? new Date() : undefined
        }, {
            allowedCurrentStatuses: [teamCluster.props.status]
        });

        return toTeamClusterView(updatedTeamCluster);
    }

    async recordHeartbeat(input: RecordHeartbeatInput): Promise<TeamClusterView> {
        const teamCluster = await this.requireTeamClusterById(input.teamClusterId);
        // A daemon that was only late is alive again: the sweep marked it, its heartbeat takes it back.
        const nextStatus = teamCluster.props.status === TeamClusterStatus.Disconnected
            ? TeamClusterStatus.Connected
            : teamCluster.props.status;
        const updatedTeamCluster = await this.persistLifecycleUpdate(teamCluster, {
            status: nextStatus,
            installedVersion: input.installedVersion,
            lastHeartbeatAt: new Date(),
            lastDisconnectAt: nextStatus === teamCluster.props.status ? undefined : null,
            roleConfig: input.roleConfig,
            hostCapabilities: input.hostCapabilities
        }, {
            allowedCurrentStatuses: [teamCluster.props.status]
        });

        if (input.metrics) {
            const systemMetrics = toSystemMetricsFromHeartbeat(updatedTeamCluster.id, input.metrics);

            void systemMetricsRepository.save(systemMetrics).catch(() => {
                logger.warn(`Failed to persist system metrics snapshot after heartbeat acknowledgement teamClusterId=${updatedTeamCluster.id}`);
            });

            emitTeamClusterMetricsUpdate(updatedTeamCluster, systemMetrics);
        }

        return toTeamClusterView(updatedTeamCluster);
    }

    async markDaemonConnected(teamClusterId: string): Promise<TeamClusterView> {
        const teamCluster = await this.requireTeamClusterById(teamClusterId);
        const nextStatus = HEARTBEAT_LOCKED_STATUSES.has(teamCluster.props.status)
            ? teamCluster.props.status
            : TeamClusterStatus.Connected;
        const updatedTeamCluster = await this.persistLifecycleUpdate(teamCluster, {
            status: nextStatus,
            lastHeartbeatAt: new Date(),
            lastDisconnectAt: null
        }, {
            allowedCurrentStatuses: [teamCluster.props.status]
        });

        return toTeamClusterView(updatedTeamCluster);
    }

    // A daemon's heartbeat is the only evidence that it lives, and it is in the database, so any server
    // instance, or one started after the daemon died, reaches the same answer. Each update is
    // conditional on the heartbeat still being stale, so a beat that lands meanwhile wins.
    async markStaleDaemonsDisconnected(cutoff: Date): Promise<number> {
        const staleEntities = await TeamClusterEntity.findBy({
            status: In(DAEMON_LIVE_STATUSES),
            lastHeartbeatAt: LessThan(cutoff)
        });
        const staleClusters = staleEntities
            .map(toTeamClusterLike)
            .filter(({ props }) => props.lastDisconnectAt === null
                || (props.lastHeartbeatAt !== null && props.lastDisconnectAt < props.lastHeartbeatAt));

        return countFinalizedTeamClusters(staleClusters, async (teamCluster) => {
            const nextStatus = teamCluster.props.status === TeamClusterStatus.Connected
                ? TeamClusterStatus.Disconnected
                : teamCluster.props.status;
            const outcome = await this.persistLifecycleUpdateOutcome(teamCluster, {
                status: nextStatus,
                lastDisconnectAt: new Date()
            }, {
                allowedCurrentStatuses: [teamCluster.props.status],
                requireHeartbeatBefore: cutoff
            });

            if (outcome.applied) {
                logger.warn(`Team cluster daemon stopped sending heartbeats teamClusterId=${teamCluster.id} teamId=${teamCluster.props.team} lastHeartbeatAt=${teamCluster.props.lastHeartbeatAt?.toISOString()} status=${nextStatus}`);
            }
            return outcome.applied;
        });
    }

    async markDeleting(teamClusterId: string): Promise<TeamClusterView> {
        const teamCluster = await this.requireTeamClusterById(teamClusterId);
        const updatedTeamCluster = await this.persistLifecycleUpdate(teamCluster, {
            status: TeamClusterStatus.Deleting
        }, {
            allowedCurrentStatuses: [teamCluster.props.status]
        });

        return toTeamClusterView(updatedTeamCluster);
    }

    async finalizeDeletingClustersByEvidence(cutoff: Date): Promise<number> {
        const deletingClusterEntities = await TeamClusterEntity.findBy({
            status: TeamClusterStatus.Deleting,
            lastDisconnectAt: LessThan(cutoff)
        });
        const deletingClusters = deletingClusterEntities.map(toTeamClusterLike);

        return countFinalizedTeamClusters(deletingClusters, async (teamCluster) => {
            const currentTeamCluster = await this.requireTeamClusterById(teamCluster.id);
            if (currentTeamCluster.props.status !== TeamClusterStatus.Deleting) return false;
            if (currentTeamCluster.props.lastDisconnectAt === null || currentTeamCluster.props.lastDisconnectAt >= cutoff) return false;

            await this.deleteTeamCluster(currentTeamCluster);
            logger.info(`Team cluster deletion completed after runtime disconnect evidence teamClusterId=${teamCluster.id} teamId=${teamCluster.props.team} lastDisconnectAt=${teamCluster.props.lastDisconnectAt}`);
            return true;
        });
    }

    async markDeletingTimeouts(cutoff: Date): Promise<number> {
        const timedOutClusterEntities = await TeamClusterEntity.findBy({
            status: TeamClusterStatus.Deleting,
            updatedAt: LessThan(cutoff)
        });
        const timedOutClusters = timedOutClusterEntities.map(toTeamClusterLike);

        return countFinalizedTeamClusters(timedOutClusters, async (teamCluster) => {
            const updateOutcome = await this.persistLifecycleUpdateOutcome(teamCluster, {
                status: TeamClusterStatus.DeleteFailed
            }, {
                allowedCurrentStatuses: [TeamClusterStatus.Deleting],
                requireUpdatedBefore: cutoff
            });

            if (!updateOutcome.applied) return false;
            if (updateOutcome.teamCluster.props.status !== TeamClusterStatus.DeleteFailed) return false;

            logger.warn(`Team cluster marked as delete-failed after delete timeout teamClusterId=${teamCluster.id} teamId=${teamCluster.props.team}`);
            return true;
        });
    }

    async deleteTeamCluster(teamCluster: TeamCluster): Promise<void> {
        const deleted = await TeamClusterEntity.delete({ id: teamCluster.id });
        if (!deleted.affected) {
            throw TeamClusterErrors.NotFound();
        }

        emitTeamClusterLifecycleDeletion(teamCluster);
    }

    publishTeamClusterUpdate(teamCluster: TeamCluster): void {
        emitTeamClusterLifecycleUpdate(teamCluster);
    }

    private async requireTeamClusterById(teamClusterId: string): Promise<TeamCluster> {
        const entity = await TeamClusterEntity.findOneBy({ id: teamClusterId });
        if (!entity) {
            throw TeamClusterErrors.NotFound();
        }

        return toTeamClusterLike(entity);
    }

    private async persistLifecycleUpdate(
        teamCluster: TeamCluster,
        update: TeamClusterLifecycleUpdate,
        preconditions: TeamClusterLifecycleUpdatePreconditions = {}
    ): Promise<TeamCluster> {
        return (await this.persistLifecycleUpdateOutcome(teamCluster, update, preconditions)).teamCluster;
    }

    private async persistLifecycleUpdateOutcome(
        teamCluster: TeamCluster,
        update: TeamClusterLifecycleUpdate,
        preconditions: TeamClusterLifecycleUpdatePreconditions = {}
    ): Promise<PersistLifecycleUpdateOutcome> {
        if (!isTeamClusterTransitionAllowed(teamCluster.props.status, update.status)) {
            logger.info(`Ignored illegal team cluster lifecycle transition teamClusterId=${teamCluster.id} teamId=${teamCluster.props.team} fromStatus=${teamCluster.props.status} toStatus=${update.status}`);

            return {
                applied: false,
                teamCluster
            };
        }

        const where: FindOptionsWhere<TeamClusterEntity> = { id: teamCluster.id };

        if (preconditions.allowedCurrentStatuses?.length) {
            where.status = In(preconditions.allowedCurrentStatuses);
        }

        if (preconditions.requireUpdatedBefore) {
            where.updatedAt = LessThan(preconditions.requireUpdatedBefore);
        }

        if (preconditions.requireHeartbeatBefore) {
            where.lastHeartbeatAt = LessThan(preconditions.requireHeartbeatBefore);
        }

        const updateResult = await TeamClusterEntity.update(where, {
            status: update.status,
            installedVersion: update.installedVersion ?? teamCluster.props.installedVersion,
            enrollmentTokenHash: update.clearEnrollmentToken ? null : teamCluster.props.enrollmentTokenHash,
            lastHeartbeatAt: update.lastHeartbeatAt === undefined
                ? teamCluster.props.lastHeartbeatAt
                : update.lastHeartbeatAt,
            lastDisconnectAt: update.lastDisconnectAt === undefined
                ? teamCluster.props.lastDisconnectAt
                : update.lastDisconnectAt,
            roleConfig: update.roleConfig ?? teamCluster.props.roleConfig,
            hostCapabilities: update.hostCapabilities ?? teamCluster.props.hostCapabilities
        });

        if (!updateResult.affected) {
            const latestTeamCluster = await this.requireTeamClusterById(teamCluster.id);

            logger.info(`Ignored stale team cluster lifecycle update teamClusterId=${teamCluster.id} teamId=${teamCluster.props.team} attemptedFromStatus=${teamCluster.props.status} attemptedToStatus=${update.status}`);

            return {
                applied: false,
                teamCluster: latestTeamCluster
            };
        }

        const updatedTeamCluster = await this.requireTeamClusterById(teamCluster.id);

        emitTeamClusterLifecycleUpdate(updatedTeamCluster);
        return {
            applied: true,
            teamCluster: updatedTeamCluster
        };
    }
}

export default new TeamClusterLifecycleService();
