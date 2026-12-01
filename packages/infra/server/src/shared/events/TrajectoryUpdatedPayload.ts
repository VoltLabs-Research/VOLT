
import type { TrajectoryStats } from '@volt/contracts/modules/trajectory/domain';
import type {
    TrajectoryStatus,
    TrajectoryFrame
} from '@shared/contracts/types/Trajectory';

export interface TrajectoryUpdatedEventPayload {
    trajectoryId: string;
    teamId: string;
    updates: {
        status?: TrajectoryStatus;
        stats?: Partial<TrajectoryStats>;
        frames?: TrajectoryFrame[];
        hasPreview?: boolean;
    };
    updatedAt: Date;
}
