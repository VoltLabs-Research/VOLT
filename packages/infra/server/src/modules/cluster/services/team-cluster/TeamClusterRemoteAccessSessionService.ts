import { RuntimeError } from '@pollium/readable/app/errors';
import type {
    TeamClusterRemoteAccessSessionView
} from '@modules/cluster/services/team-cluster/TeamClusterRemoteAccess';
import { InMemoryAbsoluteExpiryStore } from '@shared/services/InMemoryAbsoluteExpiryStore';
import { randomUUID } from 'node:crypto';
import { TeamClusterRemoteAccessTarget } from '@volt/contracts/modules/cluster/domain';
import { TeamClusterErrors } from '@volt/contracts/modules/cluster/errors';

interface CreateRemoteAccessSessionParams {
    userId: string;
    teamId: string;
    teamClusterId: string;
    target: TeamClusterRemoteAccessTarget;
}

interface ValidateRemoteAccessSessionParams {
    sessionId: string;
    userId: string;
    teamId?: string;
    teamClusterId?: string;
    target?: TeamClusterRemoteAccessTarget;
}

interface StoredRemoteAccessSession extends TeamClusterRemoteAccessSessionView {
    userId: string;
    teamId: string;
}

const REMOTE_ACCESS_SESSION_TTL_MS = 15 * 60 * 1000;
const SESSION_SWEEP_INTERVAL_MS = 5 * 60 * 1000;

const getRemoteAccessSessionExpiresAt = (session: StoredRemoteAccessSession): number => {
    return new Date(session.expiresAt).getTime();
};

class TeamClusterRemoteAccessSessionService {
    private readonly sessions = new InMemoryAbsoluteExpiryStore<string, StoredRemoteAccessSession>({
        getExpiresAt: getRemoteAccessSessionExpiresAt,
        sweepIntervalMs: SESSION_SWEEP_INTERVAL_MS
    });

    createSession(params: CreateRemoteAccessSessionParams): TeamClusterRemoteAccessSessionView {
        const createdAt = new Date();
        const expiresAt = new Date(createdAt.getTime() + REMOTE_ACCESS_SESSION_TTL_MS);
        const session: StoredRemoteAccessSession = {
            sessionId: randomUUID(),
            userId: params.userId,
            teamId: params.teamId,
            teamClusterId: params.teamClusterId,
            target: params.target,
            createdAt: createdAt.toISOString(),
            expiresAt: expiresAt.toISOString()
        };

        this.sessions.set(session.sessionId, session);

        return this.toView(session);
    }

    validateSession(params: ValidateRemoteAccessSessionParams): StoredRemoteAccessSession | RuntimeError {
        const session = this.sessions.get(params.sessionId);
        if (!session) {
            return TeamClusterErrors.RemoteAccessSessionNotFound();
        }

        if (this.sessions.isExpired(session)) {
            this.sessions.delete(params.sessionId);

            return TeamClusterErrors.RemoteAccessSessionExpired();
        }

        if (session.userId !== params.userId) {
            return TeamClusterErrors.RemoteAccessSessionForbidden();
        }

        if (params.teamId && session.teamId !== params.teamId) {
            return TeamClusterErrors.RemoteAccessSessionTeamMismatch();
        }

        if (params.teamClusterId && session.teamClusterId !== params.teamClusterId) {
            return TeamClusterErrors.RemoteAccessSessionClusterMismatch();
        }

        if (params.target && session.target !== params.target) {
            return TeamClusterErrors.RemoteAccessSessionTargetMismatch();
        }

        return session;
    }

    private cleanupExpiredSessions(): void {
        this.sessions.sweepExpired();
    }

    private toView(session: StoredRemoteAccessSession): TeamClusterRemoteAccessSessionView {
        return {
            sessionId: session.sessionId,
            teamClusterId: session.teamClusterId,
            target: session.target,
            createdAt: session.createdAt,
            expiresAt: session.expiresAt
        };
    }
}

export default new TeamClusterRemoteAccessSessionService();
