import { RuntimeError } from '@pollium/readable/app/errors';
import {
    requireConfirmedPassword,
    requireOwnedTeamCluster
} from '@modules/cluster/services/core/cluster-access';
import remoteExplorerDaemonGateway from '@modules/cluster/services/remote-explorer/RemoteExplorerDaemonGateway';
import teamClusterRemoteAccessSessionService from '@modules/cluster/services/team-cluster/TeamClusterRemoteAccessSessionService';
import type {
    TeamClusterRemoteAccessSessionView
} from '@modules/cluster/services/team-cluster/TeamClusterRemoteAccess';
import { readFilenameFromContentDisposition } from '@shared/http/responses/content-disposition';
import { createDownloadStreamResponse } from '@shared/http/responses/download-response';
import logger from '@shared/logger';
import type { RawResponse } from '@pollium/readable/http/responses';
import {
    TeamClusterRemoteAccessTarget,
    type TeamClusterRemoteExplorerEntry,
    type TeamClusterRemoteExplorerNode
} from '@volt/contracts/modules/cluster/domain';
import { TeamClusterErrors } from '@volt/contracts/modules/cluster/errors';
import { isNotFound } from '@shared/errors/upstream-error';

interface RemoteExplorerRequest {
    teamId: string;
    teamClusterId: string;
    userId: string;
    sessionId: string;
    target: TeamClusterRemoteAccessTarget;
    path: string;
}

const JSON_RENDERED_TARGETS = new Set<TeamClusterRemoteAccessTarget>([
    TeamClusterRemoteAccessTarget.DaemonTables
]);

const deriveFallbackFilename = (target: TeamClusterRemoteAccessTarget, path: string): string => {
    const lastSegment = path.split('/').filter(Boolean).pop() ?? 'download';
    return JSON_RENDERED_TARGETS.has(target) ? `${lastSegment}.json` : lastSegment;
};

class ClusterRemoteExplorerService {
    async createRemoteAccessSession(input: {
        teamId: string;
        teamClusterId: string;
        userId: string;
        password: string;
        target: TeamClusterRemoteAccessTarget;
    }): Promise<{ session: TeamClusterRemoteAccessSessionView }> {
        await requireOwnedTeamCluster(input.teamClusterId, input.teamId);
        await requireConfirmedPassword(input.userId, input.password);

        const session = teamClusterRemoteAccessSessionService.createSession({
            userId: input.userId,
            teamId: input.teamId,
            teamClusterId: input.teamClusterId,
            target: input.target
        });

        logger.info(`Created team cluster remote access session teamClusterId=${input.teamClusterId} teamId=${input.teamId} userId=${input.userId} target=${input.target}`);

        return { session };
    }

    async listRemoteExplorerEntries(input: RemoteExplorerRequest): Promise<{
        teamClusterId: string;
        target: TeamClusterRemoteAccessTarget;
        path: string;
        entries: TeamClusterRemoteExplorerEntry[];
    }> {
        await this.#preflight(input);

        return {
            teamClusterId: input.teamClusterId,
            target: input.target,
            path: input.path,
            entries: await this.#viaDaemon(
                () => remoteExplorerDaemonGateway.listEntries(input),
                TeamClusterErrors.RemoteExplorerListFailed
            )
        };
    }

    async getRemoteExplorerNode(input: RemoteExplorerRequest): Promise<{
        teamClusterId: string;
        target: TeamClusterRemoteAccessTarget;
        node: TeamClusterRemoteExplorerNode;
    }> {
        await this.#preflight(input);

        return {
            teamClusterId: input.teamClusterId,
            target: input.target,
            node: await this.#viaDaemon(
                () => remoteExplorerDaemonGateway.getNode(input),
                TeamClusterErrors.RemoteExplorerNodeFailed
            )
        };
    }

    async downloadRemoteExplorerObject(input: RemoteExplorerRequest): Promise<RawResponse> {
        await this.#preflight(input);

        const response = await this.#viaDaemon(
            () => remoteExplorerDaemonGateway.downloadObject(input),
            TeamClusterErrors.RemoteExplorerDownloadFailed,
            (error) => isNotFound(error) ? TeamClusterErrors.RemoteExplorerObjectNotFound() : error
        );
        const contentLength = Number(response.headers['content-length']);

        return createDownloadStreamResponse({
            stream: response.stream,
            contentType: response.headers['content-type'] || 'application/octet-stream',
            filename: readFilenameFromContentDisposition(response.headers['content-disposition'])
                || deriveFallbackFilename(input.target, input.path),
            contentLength: Number.isFinite(contentLength) ? contentLength : undefined,
            disposition: 'attachment'
        });
    }

    async #preflight(input: RemoteExplorerRequest): Promise<void> {
        await requireOwnedTeamCluster(input.teamClusterId, input.teamId);

        const sessionResult = teamClusterRemoteAccessSessionService.validateSession({
            sessionId: input.sessionId,
            userId: input.userId,
            teamId: input.teamId,
            teamClusterId: input.teamClusterId,
            target: input.target
        });
        if (sessionResult instanceof Error) {
            throw sessionResult;
        }
    }

    async #viaDaemon<T>(
        call: () => Promise<T>,
        failure: () => RuntimeError,
        mapError: (error: RuntimeError) => RuntimeError = (error) => error
    ): Promise<T> {
        try {
            return await call();
        } catch (error: unknown) {
            if (error instanceof RuntimeError) {
                throw mapError(error);
            }

            logger.warn(`@remote-explorer: daemon call failed: ${error instanceof Error ? error.message : String(error)}`);
            throw failure();
        }
    }
}

export default new ClusterRemoteExplorerService();
