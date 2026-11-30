export interface ProcessDaemonJobCompletionOutput {
    acknowledged: boolean;
}

// A daemon's report, with the cluster whose connection carried it: the link signed that cluster in, so
// the report itself names none.
export type ReportedBy<TReport> = TReport & { teamClusterId: string };
