import { parseTrajectoryFrameDumpTimestep, toTrajectoryObjectKeyPrefix } from '@shared/storage/storage-codec';
import { getObjectStore } from '@shared/storage/ClusterObjectStore';
import { Command, commandGroupFactory } from '@shared/commands/command';
import type { ClusterObjectStore } from '@shared/contracts/types/cluster-object-store';
import { mapLimited } from '@shared/utilities/map-limited';
import { readPositiveIntegerEnv } from '@shared/utilities/env';
import { TEAM_CLUSTER_OBJECT_STORE_BUCKET } from '@voltstack/daemon-cluster-client';
import { DaemonCommand } from '@volt/contracts/modules/cluster/daemon-commands';
import { DaemonTrajectoryErrors } from '@volt/contracts/modules/cluster/daemon-errors';

interface TrajectoryCloneFramePayload {
    timestep: number | string;
}

interface TrajectoryClonePayload {
    sourceTrajectoryId: string;
    destinationTrajectoryId: string;
    sourceClusterId: string;
    destinationClusterId: string;
    frames: TrajectoryCloneFramePayload[];
}

interface TrajectoryCloneResult {
    copiedFrames: number;
    copiedBytes: number;
}

const TRAJECTORY_CLONE_CONCURRENCY = readPositiveIntegerEnv('TRAJECTORY_CLONE_CONCURRENCY') ?? 8;
const LIST_PAGE = 500;

// Everything a trajectory is made of lives under its prefix in these buckets: the frames' dumps, the
// columnar atoms (trajectory.parquet, elements.json), the frames' models the canvas draws and the
// previews. A copy of the dumps alone left the clone with no atoms, no models and no preview.
const TRAJECTORY_BUCKETS = [
    TEAM_CLUSTER_OBJECT_STORE_BUCKET.Dumps,
    TEAM_CLUSTER_OBJECT_STORE_BUCKET.Trajectories,
    TEAM_CLUSTER_OBJECT_STORE_BUCKET.Models,
    TEAM_CLUSTER_OBJECT_STORE_BUCKET.Rasterizer
] as const;

const readFrameTimestep = (frame: TrajectoryCloneFramePayload): number => {
    const timestep = typeof frame.timestep === 'string' ? Number(frame.timestep) : frame.timestep;

    if (!Number.isInteger(timestep)) {
        throw DaemonTrajectoryErrors.CloneInvalidTimestep(String(frame.timestep));
    }

    return timestep;
};

interface CloneObject {
    bucket: string;
    objectKey: string;
}

export class TrajectoryCloneCommand {
    constructor(
        private readonly objectStore: ClusterObjectStore
    ) {}

    @Command(DaemonCommand.TrajectoryClone)
    async clone(payload: TrajectoryClonePayload): Promise<TrajectoryCloneResult> {
        if (!payload.sourceTrajectoryId || !payload.destinationTrajectoryId) {
            throw new Error('trajectory.clone requires sourceTrajectoryId and destinationTrajectoryId');
        }
        if (!payload.sourceClusterId || !payload.destinationClusterId) {
            throw new Error('trajectory.clone requires sourceClusterId and destinationClusterId');
        }

        const sourcePrefix = toTrajectoryObjectKeyPrefix(payload.sourceTrajectoryId);
        const objects = (await Promise.all(TRAJECTORY_BUCKETS.map((bucket) => this.listObjects(payload.sourceClusterId, bucket, sourcePrefix)))).flat();
        const expected = new Set(payload.frames.map(readFrameTimestep));
        const dumps = objects.filter(({ bucket, objectKey }) => (
            bucket === TEAM_CLUSTER_OBJECT_STORE_BUCKET.Dumps && expected.has(parseTrajectoryFrameDumpTimestep(objectKey) ?? Number.NaN)
        ));
        if (dumps.length < expected.size) {
            throw DaemonTrajectoryErrors.CloneMissingFrames(String(expected.size - dumps.length));
        }

        const sizes = await mapLimited(
            objects,
            TRAJECTORY_CLONE_CONCURRENCY,
            async (object) => this.copyObject(payload, object, sourcePrefix)
        );

        return {
            copiedFrames: dumps.length,
            copiedBytes: sizes.reduce((sum, value) => sum + value, 0)
        };
    }

    private async listObjects(ownerClusterId: string, bucket: string, prefix: string): Promise<CloneObject[]> {
        const objects: CloneObject[] = [];
        let cursor: string | undefined;
        do {
            const page = await this.objectStore.list(ownerClusterId, {
                bucket,
                prefix,
                cursor,
                limit: LIST_PAGE
            });
            objects.push(...page.keys.map((objectKey) => ({
                bucket,
                objectKey
            })));
            cursor = page.nextCursor;
        } while (cursor);
        return objects;
    }

    private async copyObject(payload: TrajectoryClonePayload, object: CloneObject, sourcePrefix: string): Promise<number> {
        const destinationObjectKey = `${toTrajectoryObjectKeyPrefix(payload.destinationTrajectoryId)}${object.objectKey.slice(sourcePrefix.length)}`;
        const source = await this.objectStore.getStream(payload.sourceClusterId, object.bucket, object.objectKey);
        const contentLength = source.contentLength;

        if (contentLength === undefined || contentLength < 0) {
            source.stream.destroy();
            throw new Error(`trajectory.clone could not determine object size for ${object.bucket}/${object.objectKey}`);
        }

        await this.objectStore.putObjectStream({
            ownerClusterId: payload.destinationClusterId,
            bucket: object.bucket,
            objectKey: destinationObjectKey,
            stream: source.stream,
            size: contentLength,
            metadata: {
                ...source.metadata,
                ...(source.contentType ? { 'Content-Type': source.contentType } : {}),
                ...(source.contentEncoding ? { 'Content-Encoding': source.contentEncoding } : {})
            }
        });

        return contentLength;
    }
}

export const getTrajectoryCloneCommand = commandGroupFactory(TrajectoryCloneCommand, () => new TrajectoryCloneCommand(getObjectStore()));
