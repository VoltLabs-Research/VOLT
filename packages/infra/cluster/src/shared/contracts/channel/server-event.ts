import type { DaemonJobEvent, DaemonReportEvent } from '@volt/contracts/modules/cluster/daemon-events';

export type TeamClusterDaemonServerEventMessage = DaemonJobEvent | DaemonReportEvent;
