import type { Connection } from '@pollium/readable/gateway/Gateway';
import logger from '@shared/logger';
import type { TeamClusterDaemonSocketChannel } from '@voltstack/daemon-cluster-client';
import { TeamClusterErrors } from '@volt/contracts/modules/cluster/errors';

export interface DaemonBinding {
    teamClusterId: string;
    plane: TeamClusterDaemonSocketChannel;
}

export type DaemonConnection = Connection<Partial<DaemonBinding>>;

export interface ReleasedDaemonConnection extends DaemonBinding {
    wasBound: boolean;
}

type ConnectionWaiter = (connection: DaemonConnection) => void;

const keyOf = (teamClusterId: string, plane: TeamClusterDaemonSocketChannel): string => `${plane}:${teamClusterId}`;

// The daemon connection each (cluster, plane) is served by: the newest one bound wins. A
// superseded connection stays open but gets nothing; closing it would make its daemon reconnect
// and supersede the other in turn.
class TeamClusterDaemonConnectionRegistry {
    #bound = new Map<string, DaemonConnection>();
    #bindings = new Map<string, DaemonBinding>();
    #waiters = new Map<string, Set<ConnectionWaiter>>();

    bind(connection: DaemonConnection, teamClusterId: string, plane: TeamClusterDaemonSocketChannel): void {
        const key = keyOf(teamClusterId, plane);
        const previous = this.#bound.get(key);
        if (previous && previous.id !== connection.id) {
            this.#bindings.delete(previous.id);
        }

        this.#bound.set(key, connection);
        this.#bindings.set(connection.id, {
 teamClusterId, plane 
});

        const waiters = this.#waiters.get(key);
        this.#waiters.delete(key);
        waiters?.forEach((resolve) => resolve(connection));
    }

    release(connection: DaemonConnection): ReleasedDaemonConnection | null {
        const binding = this.#bindings.get(connection.id);
        this.#bindings.delete(connection.id);
        if (!binding) {
            return null;
        }

        const key = keyOf(binding.teamClusterId, binding.plane);
        const wasBound = this.#bound.get(key)?.id === connection.id;
        if (wasBound) {
            this.#bound.delete(key);
        }

        return {
 ...binding, wasBound 
};
    }

    bindingOf(connection: DaemonConnection): DaemonBinding | undefined {
        return this.#bindings.get(connection.id);
    }

    connectionFor(teamClusterId: string, plane: TeamClusterDaemonSocketChannel): DaemonConnection | undefined {
        return this.#bound.get(keyOf(teamClusterId, plane));
    }

    hasConnection(teamClusterId: string, plane: TeamClusterDaemonSocketChannel): boolean {
        return this.#bound.has(keyOf(teamClusterId, plane));
    }

    // A daemon that just dropped usually comes back within seconds, so a caller waits for it.
    async requireConnection(
        teamClusterId: string,
        plane: TeamClusterDaemonSocketChannel,
        waitTimeoutMs: number
    ): Promise<DaemonConnection> {
        const key = keyOf(teamClusterId, plane);
        const connection = this.#bound.get(key);
        if (connection) {
            return connection;
        }

        logger.info(`[ReverseChannel] Waiting for daemon ${plane} reconnection: cluster=${teamClusterId}`);

        return new Promise<DaemonConnection>((resolve, reject) => {
            const waiters = this.#waiters.get(key) ?? new Set<ConnectionWaiter>();
            this.#waiters.set(key, waiters);

            const timeout = setTimeout(() => {
                waiters.delete(onConnected);
                if (waiters.size === 0 && this.#waiters.get(key) === waiters) this.#waiters.delete(key);
                reject(TeamClusterErrors.DaemonUnavailable());
            }, waitTimeoutMs);

            const onConnected = (next: DaemonConnection) => {
                clearTimeout(timeout);
                resolve(next);
            };
            waiters.add(onConnected);
        });
    }
}

export default new TeamClusterDaemonConnectionRegistry();
