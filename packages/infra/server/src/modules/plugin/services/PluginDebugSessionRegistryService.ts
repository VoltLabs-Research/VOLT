import { browserRealtime } from '@shared/realtime/browser-channel';
import type { ExecutionLogSegment } from '@volt/contracts/modules/cluster/daemon-events';

interface PluginDebugSessionRegistryEntry {
    // The tab that started the session, on this instance: the daemon running it reports here.
    connectionId: string;
    teamClusterId: string;
}

interface TrackedSession extends PluginDebugSessionRegistryEntry {
    // The time its nodes ran, summed as they complete: stepping waits on the user, so the session's
    // wall time says nothing about the plugin.
    runMs: number;
}

class PluginDebugSessionRegistryService {
    private readonly sessions = new Map<string, TrackedSession>();

    registerSession(sessionId: string, entry: PluginDebugSessionRegistryEntry): void {
        this.sessions.set(sessionId, {
            ...entry,
            runMs: 0
        });
    }

    recordNodeRun(sessionId: string, durationMs: number): void {
        const session = this.sessions.get(sessionId);
        if (session) {
            session.runMs += durationMs;
        }
    }

    getSession(sessionId: string): TrackedSession | undefined {
        return this.sessions.get(sessionId);
    }

    unregisterSession(sessionId: string): TrackedSession | undefined {
        const entry = this.sessions.get(sessionId);
        this.sessions.delete(sessionId);
        return entry;
    }

    unregisterSessionsOf(connectionId: string): Array<[string, PluginDebugSessionRegistryEntry]> {
        const removed: Array<[string, PluginDebugSessionRegistryEntry]> = [];

        for (const [sessionId, entry] of this.sessions.entries()) {
            if (entry.connectionId !== connectionId) {
                continue;
            }

            removed.push([sessionId, entry]);
            this.sessions.delete(sessionId);
        }

        return removed;
    }

    listSessions(): Array<[string, PluginDebugSessionRegistryEntry]> {
        return Array.from(this.sessions.entries());
    }

    emitLogChunk(
        sessionId: string,
        expectedTeamClusterId: string,
        nodeId: string,
        segments: ExecutionLogSegment[]
    ): boolean {
        const entry = this.sessions.get(sessionId);
        if (!entry || entry.teamClusterId !== expectedTeamClusterId) {
            return false;
        }

        return browserRealtime.send(entry.connectionId, 'debug:node:log-chunk', {
            sessionId,
            nodeId,
            segments
        });
    }
}

export default new PluginDebugSessionRegistryService();
