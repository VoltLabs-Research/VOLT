import teamClusterLifecycleService from '@modules/cluster/services/team-cluster/TeamClusterLifecycleService';
import logger from '@shared/logger';
import { readNumberEnv, readPositiveIntegerEnv } from '@shared/utilities/env';

const TEAM_CLUSTER_HEARTBEAT_SWEEP_INTERVAL_MS = readNumberEnv('TEAM_CLUSTER_HEARTBEAT_SWEEP_INTERVAL_MS', 15_000);
const TEAM_CLUSTER_DELETE_TIMEOUT_MS = readNumberEnv('TEAM_CLUSTER_DELETE_TIMEOUT_MS', 120_000);
// A daemon beats every 10 s (an SDK daemon every 30 s), so a minute is several missed beats, and
// longer than a daemon takes to come back after a dropped link.
const TEAM_CLUSTER_DAEMON_DISCONNECT_GRACE_MS = readPositiveIntegerEnv('TEAM_CLUSTER_DAEMON_DISCONNECT_GRACE_MS', 60_000);

class TeamClusterHeartbeatMonitor {
    private interval?: NodeJS.Timeout;

    start(): void {
        if (this.interval) {
            return;
        }

        this.interval = setInterval(() => {
            this.runSweep().catch((error: unknown) => {
                logger.error(error, '[TeamClusterHeartbeatMonitor] Failed to sweep cluster lifecycle');
            });
        }, TEAM_CLUSTER_HEARTBEAT_SWEEP_INTERVAL_MS);
        this.interval.unref();
    }

    stop(): void {
        if (!this.interval) {
            return;
        }

        clearInterval(this.interval);
        this.interval = undefined;
    }

    async runSweep(): Promise<void> {
        const now = Date.now();
        const disconnectEvidenceCutoff = new Date(now - TEAM_CLUSTER_HEARTBEAT_SWEEP_INTERVAL_MS);
        const deleteCutoff = new Date(now - TEAM_CLUSTER_DELETE_TIMEOUT_MS);
        const heartbeatCutoff = new Date(now - TEAM_CLUSTER_DAEMON_DISCONNECT_GRACE_MS);

        await teamClusterLifecycleService.markStaleDaemonsDisconnected(heartbeatCutoff);
        await Promise.all([
            teamClusterLifecycleService.finalizeDeletingClustersByEvidence(disconnectEvidenceCutoff),
            teamClusterLifecycleService.markDeletingTimeouts(deleteCutoff)
        ]);
    }
}

export default new TeamClusterHeartbeatMonitor();
