import type {
    TeamClusterDaemonHeartbeatCommand,
    TeamClusterDaemonMessage as SdkTeamClusterDaemonMessage
} from '@voltstack/daemon-cluster-client';
import type { DaemonJobEvent } from '@volt/contracts/modules/cluster/daemon-events';

export type TeamClusterDaemonServerEventMessage =
    | DaemonJobEvent
    | (TeamClusterDaemonHeartbeatCommand & { type: 'runtime-heartbeat' });

export type TeamClusterDaemonMessage = SdkTeamClusterDaemonMessage | TeamClusterDaemonServerEventMessage;
