import { singleton } from '@shared/utilities/singleton';
import type { WorkerBinding } from '@shared/queues/worker-registry';
import { getQueueScopeLimitsRegistry } from '@shared/queues/QueueScopeLimitsRegistry';
import { getObjectStore } from '@shared/storage/ClusterObjectStore';
import { getDaemonArtifactReporter } from '@modules/analysis/services/DaemonArtifactReporter';
import { getDaemonJobReporter } from '@modules/jobs/services/DaemonJobReporter';
import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';

import { BaseWorker } from '@shared/queues/BaseWorker';
import { createLifecycleStatusReporter } from '@shared/queues/create-status-reporter';
import { QueueService, getQueueService } from '@shared/queues/QueueService';
import type { QueueScopeKey, QueueScopeLimitsRegistry } from '@shared/queues/QueueScopeLimitsRegistry';
import { withJobLifecycle } from '@shared/queues/with-job-lifecycle';
import { ARTIFACT_UPLOAD_QUEUE_NAME } from '@core/constants/queue-names';
import type { ClusterObjectStore } from '@shared/contracts/types/cluster-object-store';
import { logAndSwallow } from '@shared/utilities/error-message';
import { safeRemovePath } from '@shared/utilities/safe-remove-path';
import type { ArtifactUploadBatchJobPayload } from '@shared/contracts/types/artifact-upload';
import type { BaseArtifactUploadEventData } from '@modules/plugin/events/plugin-events';
import { readPositiveIntegerEnv } from '@shared/utilities/env';
import { compressFileWithZstd } from '@shared/storage/storage-codec';
import { mapLimited } from '@shared/utilities/map-limited';
import { createAnalysisStageReporter } from '@modules/analysis/services/workflow/AnalysisStageReporter';
import type { DaemonJobReporter } from '@modules/jobs/services/DaemonJobReporter';
import type { SceneArtifactUpsertItem } from '@volt/contracts/modules/cluster/daemon-events';
import type { AnalysisStageReportInput, AnalysisStageReporter } from '@shared/contracts/types/analysis-stage-reporter';

const DEFAULT_PER_JOB_UPLOAD_CONCURRENCY = 4;

interface ArtifactUploadReporter {
    flushPendingArtifacts(): Promise<void>;
    reportArtifact(input: SceneArtifactUpsertItem): Promise<void>;
}

const DEFAULT_ARTIFACT_UPLOAD_CONCURRENCY = readPositiveIntegerEnv('ARTIFACT_UPLOAD_CONCURRENCY') ?? 8;

export class ArtifactUploadWorker extends BaseWorker<ArtifactUploadBatchJobPayload> {
    protected readonly queueName = ARTIFACT_UPLOAD_QUEUE_NAME;
    protected readonly scopeKey: QueueScopeKey = 'artifactUpload';
    private readonly buildStatusReporter: ReturnType<typeof createLifecycleStatusReporter<BaseArtifactUploadEventData>>;

    constructor(
        queueService: QueueService,
        queueScopeLimitsRegistry: QueueScopeLimitsRegistry,
        private readonly objectStore: ClusterObjectStore,
        private readonly daemonArtifactReporter: ArtifactUploadReporter,
        private readonly daemonJobReporter: DaemonJobReporter
    ) {
        super({
            queueService,
            scopeLimitsRegistry: queueScopeLimitsRegistry
        });
        this.buildStatusReporter = createLifecycleStatusReporter<BaseArtifactUploadEventData>(
            {
                started: daemonJobReporter.reportArtifactUploadStarted,
                completed: daemonJobReporter.reportArtifactUploadCompleted
            },
            'artifact upload'
        );
    }

    start(concurrency: number = DEFAULT_ARTIFACT_UPLOAD_CONCURRENCY): void {
        super.start(concurrency);
    }

    protected async process(payload: ArtifactUploadBatchJobPayload): Promise<void> {
        const reportStatus = this.buildStatusReporter(this.statusPayloadOf(payload));
        const stageReporter = this.stageReporterOf(payload);

        await withJobLifecycle(
            {
                reportStatus: (status) => {
                    reportStatus(status);
                    void stageReporter.report({
                        ...this.uploadStageOf(payload),
                        stageStatus: status === 'started' ? 'running' : 'completed'
                    });
                }
            },
            () => mapLimited(payload.uploads, DEFAULT_PER_JOB_UPLOAD_CONCURRENCY, (upload) => this.uploadOne(upload))
        );
        await this.settleBatch(payload);
    }

    protected async failed(payload: ArtifactUploadBatchJobPayload, reason: string): Promise<void> {
        await this.daemonJobReporter.reportArtifactUploadFailed({
            ...this.statusPayloadOf(payload),
            error: reason
        });
        await this.stageReporterOf(payload).report({
            ...this.uploadStageOf(payload),
            stageStatus: 'failed',
            detail: reason
        });
        await this.settleBatch(payload);
    }

    // The artifacts the batch did upload are reported, and its files go: no attempt will read them.
    private async settleBatch(payload: ArtifactUploadBatchJobPayload): Promise<void> {
        await this.daemonArtifactReporter.flushPendingArtifacts().catch(
            logAndSwallow('error',
                {
                    jobId: payload.jobId,
                    trajectoryId: payload.trajectoryId
                },
                'Failed to flush pending artifacts')
        );
        await this.cleanupBatchDirectory(payload.batchDirectory);
    }

    private statusPayloadOf(payload: ArtifactUploadBatchJobPayload): BaseArtifactUploadEventData {
        return {
            jobId: payload.jobId,
            analysisId: payload.analysisId,
            teamId: payload.teamId,
            trajectoryId: payload.trajectoryId,
            timestep: payload.timestep
        };
    }

    private stageReporterOf(payload: ArtifactUploadBatchJobPayload): AnalysisStageReporter {
        return createAnalysisStageReporter(this.daemonJobReporter, {
            jobId: payload.analysisJobId,
            name: 'Artifact Upload',
            analysisId: payload.analysisId,
            teamId: payload.teamId,
            trajectoryId: payload.trajectoryId,
            timestep: payload.timestep
        });
    }

    private uploadStageOf(payload: ArtifactUploadBatchJobPayload): Omit<AnalysisStageReportInput, 'stageStatus'> {
        return {
            stageKey: `${payload.jobId}:artifact-upload`,
            label: 'Upload artifacts',
            stageType: 'artifact-upload'
        };
    }

    private async uploadOne(upload: ArtifactUploadBatchJobPayload['uploads'][number]): Promise<void> {
        const compressed = this.shouldCompress(upload.contentType);
        const sourcePath = compressed ? `${upload.sourcePath}.zst` : upload.sourcePath;
        if (compressed) {
            await compressFileWithZstd(upload.sourcePath, sourcePath);
        }

        const objectKey = this.resolveObjectKey(upload.objectKey, upload.contentType, compressed);
        const contentEncoding = compressed ? 'zstd' : upload.contentEncoding;

        try {
            const stat = await fs.stat(sourcePath);
            await this.objectStore.putObjectStream({
                ownerClusterId: upload.ownerClusterId,
                bucket: upload.bucket,
                objectKey,
                stream: createReadStream(sourcePath),
                size: stat.size,
                metadata: {
                    ...(upload.contentType ? { 'Content-Type': upload.contentType } : {}),
                    ...(contentEncoding ? { 'Content-Encoding': contentEncoding } : {}),
                    ...upload.metadata
                }
            });

            if (upload.reportArtifact) {
                await this.daemonArtifactReporter.reportArtifact({
                    ...upload.reportArtifact,
                    objectName: objectKey,
                    metadata: {
                        ...upload.reportArtifact.metadata,
                        compressionCodec: contentEncoding === 'zstd' ? 'zstd' : undefined
                    }
                });
            }
        } finally {
            if (compressed) {
                await safeRemovePath(sourcePath);
            }
        }
    }

    private async cleanupBatchDirectory(batchDirectory: string): Promise<void> {
        await safeRemovePath(batchDirectory, { recursive: true });
    }

    private shouldCompress(contentType: string | undefined): boolean {
        return contentType === 'model/gltf-binary';
    }

    private resolveObjectKey(objectKey: string, contentType: string | undefined, compressed: boolean): string {
        if (!compressed) {
            return objectKey;
        }
        if (contentType === 'model/gltf-binary' && !objectKey.endsWith('.glb.zst')) {
            return `${objectKey}.zst`;
        }
        return objectKey;
    }
}

export const artifactUploadWorker: WorkerBinding = {
    name: 'artifact-upload',
    scope: 'compute',
    concurrencyKey: 'artifactUpload',
    tracksConcurrencyWhileRunning: true,
    resolve: singleton((): ArtifactUploadWorker => new ArtifactUploadWorker(getQueueService(), getQueueScopeLimitsRegistry(), getObjectStore(), getDaemonArtifactReporter(), getDaemonJobReporter()))
};
