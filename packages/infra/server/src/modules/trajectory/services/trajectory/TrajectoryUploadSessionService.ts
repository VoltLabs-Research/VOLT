
import Trajectory from '@modules/trajectory/models/Trajectory';
import TrajectoryUploadSession from '@modules/trajectory/models/TrajectoryUploadSession';
import CatalogFolder from '@shared/persistence/models/CatalogFolder';
import { CatalogFolderKind } from '@shared/catalog/CatalogFolder';
import { TrajectoryUploadSessionStatus } from '@modules/trajectory/contracts/trajectory-upload-session';

import objectGatewayClient from '@modules/cluster/services/object-gateway/TeamClusterObjectGatewayClient';
import teamClusterSelectionService from '@modules/cluster/services/team-cluster/TeamClusterSelectionService';
import storagePlacementService from '@modules/cluster/services/storage/StoragePlacementService';
import { replaceTrajectoryFrames } from '@modules/trajectory/services/trajectory/TrajectoryFrameStore';
import { toTrajectoryRecord } from '@modules/trajectory/services/trajectory/trajectory-record';
import {
    discardFailedCommit,
    isNoValidFramesError,
    isUnreadableStagedObjectError,
    persistIngestedFrames,
    projectQueuedGlbJobs,
    requestTrajectoryIngest
} from '@modules/trajectory/services/trajectory/trajectory-ingest-commit';
import {
    MAX_UPLOAD_FILE_SIZE,
    UPLOAD_CHUNK_SIZE,
    UPLOAD_SESSION_TTL_SECONDS,
    planUploadFiles,
    resolveTrajectoryName,
    selectUploadableFiles,
    signUploadFiles
} from '@modules/trajectory/services/trajectory/trajectory-upload-plan';

import eventBus from '@shared/events/PostgresEventBus';
import logger from '@shared/logger';
import { TrajectoryStatus } from '@shared/contracts/types/Trajectory';

import type {
    CreateTrajectoryUploadSessionInput,
    CreateTrajectoryUploadSessionOutput,
    TrajectoryUploadSessionRequest
} from '@modules/trajectory/services/TrajectoryServiceTypes';
import path from 'node:path';
import { TEAM_CLUSTER_OBJECT_STORE_BUCKET } from '@voltstack/daemon-cluster-client';
import { ValidationError } from '@pollium/readable/app/errors';
import { TrajectoryErrors, TrajectoryUploadSessionErrors } from '@volt/contracts/modules/trajectory/errors';

class TrajectoryUploadSessionService {
    async create(input: CreateTrajectoryUploadSessionInput): Promise<CreateTrajectoryUploadSessionOutput> {
        const { teamId, userId, files } = input;

        const oversized = files.find((file) => file.size > MAX_UPLOAD_FILE_SIZE);
        if (oversized) {
            throw new ValidationError({ files: `At most ${MAX_UPLOAD_FILE_SIZE} bytes per file` });
        }

        const uploadableFiles = selectUploadableFiles(files);
        const name = resolveTrajectoryName(input.name, uploadableFiles.map(({ file }) => file));

        if (!name || uploadableFiles.length === 0) {
            throw new ValidationError({ files: 'No trajectory file to upload' });
        }

        if (uploadableFiles.length < files.length) {
            logger.warn(
                `[TrajectoryUploadSessionService] Dropping ${files.length - uploadableFiles.length} empty file(s) from upload teamId=${teamId} name=${name}`
            );
        }

        if (input.folderId) {
            const folder = await CatalogFolder.findOneBy({
                id: input.folderId,
                team: teamId,
                kind: CatalogFolderKind.Trajectory
            });
            if (!folder) {
                throw TrajectoryErrors.FolderNotFound();
            }
        }

        const storageClusterId = await teamClusterSelectionService.resolveStorageClusterId(teamId, input.teamClusterId);
        const extension = path.extname(name);
        const now = new Date();

        const trajectory = await Trajectory.create({
            name: extension ? name.slice(0, -extension.length) : name,
            team: teamId,
            folder: input.folderId ?? null,
            storageClusterId,
            createdBy: userId,
            status: TrajectoryStatus.Processing,
            stats: {
                totalFiles: 0,
                totalSize: 0
            },
            hasPreview: false,
            isPublic: true,
            updatedAt: now,
            createdAt: now
        }).save();

        await storagePlacementService.ensurePlacement('trajectory', trajectory.id);

        const expiresAt = new Date(Date.now() + UPLOAD_SESSION_TTL_SECONDS * 1000);
        const sessionFiles = planUploadFiles(trajectory.id, uploadableFiles);

        const uploadSession = await TrajectoryUploadSession.create({
            team: teamId,
            user: userId,
            ownerClusterId: storageClusterId,
            bucket: TEAM_CLUSTER_OBJECT_STORE_BUCKET.Dumps,
            resourceKind: 'trajectory',
            resourceId: trajectory.id,
            files: sessionFiles,
            expiresAt
        }).save();

        await eventBus.emit('trajectory.created', {
            trajectoryId: trajectory.id,
            trajectoryName: name,
            teamId,
            userId
        });

        return {
            trajectory: toTrajectoryRecord(trajectory),
            uploadSession: {
                id: uploadSession.id,
                chunkSize: UPLOAD_CHUNK_SIZE,
                expiresAt: expiresAt.toISOString(),
                files: await signUploadFiles({
                    teamId,
                    userId,
                    storageClusterId,
                    trajectoryId: trajectory.id,
                    sessionId: uploadSession.id,
                    files: sessionFiles
                })
            }
        };
    }

    async commit(input: TrajectoryUploadSessionRequest): Promise<{ trajectoryId: string }> {
        const session = await this.#requireOwnedSession(input);
        const trajectoryId = session.resourceId;

        if (session.status === TrajectoryUploadSessionStatus.Committed) {
            return { trajectoryId };
        }

        this.#assertCommittable(session);

        try {
            const result = await requestTrajectoryIngest(session, input.teamId);

            const trajectory = await Trajectory.findOneBy({ id: trajectoryId });
            const frames = await persistIngestedFrames(trajectoryId, input.teamId, result.frames);

            if (trajectory) {
                await Object.assign(trajectory, {
                    status: TrajectoryStatus.Processing,
                    stats: result.stats
                }).save();
            }
            await replaceTrajectoryFrames(trajectoryId, frames);

            await projectQueuedGlbJobs(
                trajectoryId,
                trajectory?.name || 'Trajectory',
                input.teamId,
                session.ownerClusterId,
                frames
            );

            await Object.assign(session, {
                status: TrajectoryUploadSessionStatus.Committed
            }).save();

            await eventBus.emit('trajectory.updated', {
                trajectoryId,
                teamId: input.teamId,
                updates: {
                    status: TrajectoryStatus.Processing,
                    stats: result.stats
                },
                updatedAt: new Date()
            });

            return { trajectoryId };
        } catch (error: unknown) {
            logger.error(error, `[TrajectoryUploadSessionService] Commit failed for uploadSessionId=${session.id}`);
            await discardFailedCommit(session.id, trajectoryId, input);

            if (isUnreadableStagedObjectError(error)) {
                throw TrajectoryErrors.CreationStagedObjectUnreadable();
            }

            if (isNoValidFramesError(error)) {
                throw TrajectoryErrors.CreationNoValidFiles();
            }

            throw error;
        }
    }

    async cancel(input: TrajectoryUploadSessionRequest): Promise<void> {
        const session = await this.#requireOwnedSession(input);

        if (session.status === TrajectoryUploadSessionStatus.Committed) {
            throw TrajectoryUploadSessionErrors.AlreadyCommitted();
        }

        const ownerClusterId = session.ownerClusterId;
        const discardObject = (objectKey: string): Promise<void> => (
            objectGatewayClient.deleteObject(ownerClusterId, session.bucket, objectKey).catch((error) => {
                logger.debug(error, `[TrajectoryUploadSessionService] Failed to delete ${objectKey}`);
            })
        );

        await Promise.all(session.files.flatMap((file) => [
            discardObject(file.finalObjectKey),
            ...file.parts.map((part) => discardObject(part.objectKey))
        ]));

        await Object.assign(session, { status: TrajectoryUploadSessionStatus.Cancelled }).save();
        await Trajectory.update({ id: session.resourceId }, { status: TrajectoryStatus.Failed }).catch(() => {});
    }

    async #requireOwnedSession(input: TrajectoryUploadSessionRequest): Promise<TrajectoryUploadSession> {
        const session = await TrajectoryUploadSession.findOneBy({ id: input.uploadSessionId });
        if (!session) {
            throw TrajectoryUploadSessionErrors.NotFound();
        }
        if (session.team !== input.teamId || session.user !== input.userId) {
            throw TrajectoryUploadSessionErrors.Forbidden();
        }

        return session;
    }

    #assertCommittable(session: TrajectoryUploadSession): void {
        if (session.status !== TrajectoryUploadSessionStatus.Pending) {
            throw TrajectoryUploadSessionErrors.NotPending();
        }
        if (session.expiresAt.getTime() <= Date.now()) {
            throw TrajectoryUploadSessionErrors.Expired();
        }
        if (session.resourceKind !== 'trajectory') {
            throw TrajectoryUploadSessionErrors.UnsupportedResource();
        }
    }
}

export default new TrajectoryUploadSessionService();
