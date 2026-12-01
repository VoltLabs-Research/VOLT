import { singleton } from '@shared/utilities/singleton';
import type { WorkerBinding } from '@shared/queues/worker-registry';
import { getQueueService } from '@shared/queues/QueueService';
import { getQueueScopeLimitsRegistry } from '@shared/queues/QueueScopeLimitsRegistry';
import { getTrajectoryAutoPreviewClaimStore } from '@modules/trajectory/services/storage/TrajectoryAutoPreviewClaimStore';
import { getRasterizer } from '@modules/trajectory/services/raster/Rasterizer';
import { getDaemonJobReporter } from '@modules/jobs/services/DaemonJobReporter';

import { BaseWorker } from '@shared/queues/BaseWorker';
import { createLifecycleStatusReporter } from '@shared/queues/create-status-reporter';
import type { QueueService } from '@shared/queues/QueueService';
import type { QueueScopeKey, QueueScopeLimitsRegistry } from '@shared/queues/QueueScopeLimitsRegistry';
import { withJobLifecycle } from '@shared/queues/with-job-lifecycle';
import { TRAJECTORY_RASTER_QUEUE_NAME } from '@core/constants/queue-names';
import { type RasterQueueJobPayload } from '@shared/contracts/types/queue-trajectory';
import { logAndSwallow } from '@shared/utilities/error-message';
import type { Rasterizer } from '@modules/trajectory/services/raster/Rasterizer';
import type { TrajectoryAutoPreviewClaimStore } from '@modules/trajectory/services/storage/TrajectoryAutoPreviewClaimStore';
import type { DaemonJobReporter } from '@modules/jobs/services/DaemonJobReporter';
import { TEAM_CLUSTER_OBJECT_STORE_BUCKET } from '@voltstack/daemon-cluster-client';

export class TrajectoryRasterWorker extends BaseWorker<RasterQueueJobPayload> {
    protected readonly queueName = TRAJECTORY_RASTER_QUEUE_NAME;
    protected readonly scopeKey: QueueScopeKey = 'trajectoryRasterization';
    private readonly buildStatusReporter: ReturnType<typeof createLifecycleStatusReporter<RasterQueueJobPayload>>;

    constructor(
        queueService: QueueService,
        queueScopeLimitsRegistry: QueueScopeLimitsRegistry,
        private readonly trajectoryAutoPreviewClaimStore: TrajectoryAutoPreviewClaimStore,
        private readonly rasterizer: Rasterizer,
        private readonly daemonJobReporter: DaemonJobReporter
    ) {
        super({
            queueService,
            scopeLimitsRegistry: queueScopeLimitsRegistry
        });
        this.buildStatusReporter = createLifecycleStatusReporter<RasterQueueJobPayload>(
            {
                started: daemonJobReporter.reportRasterStarted,
                completed: daemonJobReporter.reportRasterCompleted
            },
            'trajectory raster'
        );
    }

    protected async process(payload: RasterQueueJobPayload): Promise<void> {
        await withJobLifecycle(
            { reportStatus: this.buildStatusReporter(payload) },
            () => this.rasterizer.rasterizePreview({
                inputBucket: TEAM_CLUSTER_OBJECT_STORE_BUCKET.Models,
                inputObjectKey: payload.modelObjectKey,
                inputOwnerClusterId: payload.modelOwnerClusterId,
                outputObjectKey: payload.outputObjectKey,
                outputOwnerClusterId: payload.outputOwnerClusterId
            })
        );
        await this.releaseAutoPreview(payload);
    }

    protected async failed(payload: RasterQueueJobPayload, reason: string): Promise<void> {
        await this.daemonJobReporter.reportRasterFailed({
            ...payload,
            error: reason
        });
        await this.releaseAutoPreview(payload);
    }

    // A trajectory has one auto preview job at a time (TrajectoryRasterQueue); its claim goes once
    // the job is done.
    private async releaseAutoPreview(payload: RasterQueueJobPayload): Promise<void> {
        if (!payload.metadata.autoPreview) return;

        await this.trajectoryAutoPreviewClaimStore
            .releaseRasterization(payload.trajectoryId)
            .catch(logAndSwallow('error',
                {
                    jobId: payload.jobId,
                    trajectoryId: payload.trajectoryId
                },
                'Failed to release trajectory auto-preview claim'));
    }
}

export const trajectoryRasterWorker: WorkerBinding = {
    name: 'trajectory-raster',
    scope: 'always',
    concurrencyKey: 'rasterizer',
    tracksConcurrencyWhileRunning: true,
    resolve: singleton((): TrajectoryRasterWorker => new TrajectoryRasterWorker(getQueueService(), getQueueScopeLimitsRegistry(), getTrajectoryAutoPreviewClaimStore(), getRasterizer(), getDaemonJobReporter()))
};
