import TeamClusterEntity from '@modules/cluster/models/TeamCluster';
import { toTeamClusterLike } from '@modules/cluster/contracts/team-cluster';
import objectGatewayClient from '@modules/cluster/services/object-gateway/TeamClusterObjectGatewayClient';
import daemonCredentialGuard from '@modules/cluster/services/daemon/DaemonCredentialGuard';

import type {
    TeamClusterObjectGatewayHeadResponse,
    TeamClusterObjectGatewayListRequest,
    TeamClusterObjectGatewayListResponse,
    TeamClusterObjectGatewayStreamResponse
} from '@shared/contracts/types/TeamClusterObjectGateway';
import type { Readable as NodeReadable } from 'node:stream';
import { ClusterDaemonErrors } from '@volt/contracts/modules/cluster/errors';

interface TeamClusterTeamIdentity {
    props: {
        team: string;
    };
}



type FindOwnerClusterById = (ownerClusterId: string) => Promise<TeamClusterTeamIdentity | null>;


interface TeamClusterObjectStoreWriteInput {
    bucket: string;
    objectKey: string;
    stream: NodeReadable;
    contentLength?: number;
    contentType?: string;
    contentEncoding?: string;
    metadata: Record<string, string>;
}

interface TeamClusterObjectStoreReadOptions {
    skipMetadata?: boolean;
    rangeHeader?: string;
}

export type TeamClusterObjectStoreHeadResponse = TeamClusterObjectGatewayHeadResponse;

const requesterCredentialsBrand = Symbol('TeamClusterObjectStoreRequesterCredentials');
const authorizedAccessBrand = Symbol('TeamClusterObjectStoreAuthorizedAccess');

interface TeamClusterObjectStoreRequesterCredentials {
    readonly requesterClusterId: string;
    readonly daemonPassword: string;
    readonly [requesterCredentialsBrand]: true;
}

interface AuthorizedTeamClusterObjectStoreAccess {
    readonly ownerClusterId: string;
    readonly [authorizedAccessBrand]: true;
}

const findOwnerClusterById: FindOwnerClusterById = async (ownerClusterId) => {
    const ownerClusterEntity = await TeamClusterEntity.findOneBy({ id: ownerClusterId });
    return ownerClusterEntity ? toTeamClusterLike(ownerClusterEntity) : null;
};

class TeamClusterObjectStoreProxyService {
    requireRequesterCredentials(
        requesterClusterId: string | undefined,
        daemonPassword: string | undefined
    ): TeamClusterObjectStoreRequesterCredentials {
        if (!requesterClusterId || !daemonPassword) {
            throw ClusterDaemonErrors.ObjectStoreUnauthorized();
        }

        return Object.freeze({
            requesterClusterId,
            daemonPassword,
            [requesterCredentialsBrand]: true as const
        });
    }

    async authorizeOwner(
        credentials: TeamClusterObjectStoreRequesterCredentials,
        ownerClusterId: string
    ): Promise<AuthorizedTeamClusterObjectStoreAccess> {
        const requesterCluster = await daemonCredentialGuard.requireByDaemonPassword(
            credentials.requesterClusterId,
            credentials.daemonPassword
        );
        const ownerCluster = await findOwnerClusterById(ownerClusterId);

        if (!ownerCluster) {
            throw ClusterDaemonErrors.ObjectStoreOwnerNotFound();
        }

        if (ownerCluster.props.team !== requesterCluster.props.team) {
            throw ClusterDaemonErrors.ObjectStoreForbidden();
        }

        return Object.freeze({
            ownerClusterId,
            [authorizedAccessBrand]: true as const
        });
    }

    async list(
        access: AuthorizedTeamClusterObjectStoreAccess,
        request: TeamClusterObjectGatewayListRequest
    ): Promise<TeamClusterObjectGatewayListResponse> {
        return objectGatewayClient.list(access.ownerClusterId, request);
    }

    async deletePrefix(
        access: AuthorizedTeamClusterObjectStoreAccess,
        bucket: string,
        prefix: string
    ): Promise<number | undefined> {
        return objectGatewayClient.deleteByPrefix(access.ownerClusterId, bucket, prefix);
    }

    async head(
        access: AuthorizedTeamClusterObjectStoreAccess,
        bucket: string,
        objectKey: string
    ): Promise<TeamClusterObjectStoreHeadResponse> {
        return objectGatewayClient.head(access.ownerClusterId, bucket, objectKey);
    }

    async openRead(
        access: AuthorizedTeamClusterObjectStoreAccess,
        bucket: string,
        objectKey: string,
        options?: TeamClusterObjectStoreReadOptions
    ): Promise<TeamClusterObjectGatewayStreamResponse> {
        return objectGatewayClient.getStream(access.ownerClusterId, bucket, objectKey, options);
    }

    async write(
        access: AuthorizedTeamClusterObjectStoreAccess,
        input: TeamClusterObjectStoreWriteInput
    ): Promise<void> {
        await objectGatewayClient.putStream(access.ownerClusterId, {
            bucket: input.bucket,
            objectKey: input.objectKey,
            stream: input.stream,
            contentLength: this.#requireContentLength(input.contentLength),
            ...(input.contentType ? { contentType: input.contentType } : {}),
            ...(input.contentEncoding ? { contentEncoding: input.contentEncoding } : {}),
            metadata: input.metadata
        });
    }

    async delete(
        access: AuthorizedTeamClusterObjectStoreAccess,
        bucket: string,
        objectKey: string
    ): Promise<void> {
        await objectGatewayClient.deleteObject(access.ownerClusterId, bucket, objectKey);
    }

    #requireContentLength(contentLength: number | undefined): number {
        if (contentLength === undefined) {
            throw ClusterDaemonErrors.ObjectStoreContentLengthRequired();
        }

        if (!Number.isInteger(contentLength) || contentLength < 0) {
            throw ClusterDaemonErrors.ObjectStoreInvalidContentLength();
        }

        return contentLength;
    }
}

export default new TeamClusterObjectStoreProxyService();
