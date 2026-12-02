import { singleton } from '@shared/utilities/singleton';
import { getDaemonStateStore } from '@shared/persistence/DaemonStateStore';
import { toAutoPreviewRasterClaimKey } from '@shared/persistence/daemon-state-keys';
import type { DaemonStateStore } from '@shared/persistence/DaemonStateStore';

const AUTO_PREVIEW_CLAIM_TTL_SECONDS = 30 * 60;

export class TrajectoryAutoPreviewClaimStore {
    constructor(
        private readonly stateStore: DaemonStateStore
    ) {
    }

    claimRasterization(trajectoryId: string): Promise<boolean> {
        return this.stateStore.setKeyIfAbsent(
            toAutoPreviewRasterClaimKey(trajectoryId),
            new Date().toISOString(),
            AUTO_PREVIEW_CLAIM_TTL_SECONDS
        );
    }

    async releaseRasterization(trajectoryId: string): Promise<void> {
        await this.stateStore.deleteKeys([toAutoPreviewRasterClaimKey(trajectoryId)]);
    }
};

export const getTrajectoryAutoPreviewClaimStore = singleton((): TrajectoryAutoPreviewClaimStore => new TrajectoryAutoPreviewClaimStore(getDaemonStateStore()));
