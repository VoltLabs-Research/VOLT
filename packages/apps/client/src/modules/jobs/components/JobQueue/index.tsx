import { Button, cn } from '@heroui/react';
import { JobStatus } from '@volt/contracts/modules/jobs/domain';
import JobProgressBar from '@/modules/jobs/components/JobProgressBar';
import { formatProgressPercent, readJobProgress } from '@/modules/jobs/utils/job-progress';
import useRetryJobAnalysis from './use-retry-job-analysis';
import { describeJobError } from '@/modules/jobs/i18n/errors';
import { formatDistanceToNow } from 'date-fns';
import { sileo } from 'sileo';
import { Redo2 } from 'lucide-react';
import type { Job } from '@volt/contracts/modules/jobs/domain';

interface JobQueueProps {
    job: Job;
    isChild: boolean;
};

interface StatusConfigEntry {
    toneClassName: string;
};

const queueTypeNames: Record<string, string> = {
    'analysis_processing': 'Analysis',
    'trajectory_rasterization': 'Rasterization',
    'trajectory_glb_conversion': 'GLB Conversion',
    'trajectory_compression': 'Compression',
    'cloud_upload': 'Uploading to Cluster',
    'cluster_transfer': 'Storage Transfer'
};

const getJobDisplayName = (job: Job): string => {
    if (job.name) return job.name;
    if (job.queueType && queueTypeNames[job.queueType]) return queueTypeNames[job.queueType];
    if (job.queueType) return job.queueType;
    return 'Job';
};

const formatDuration = (ms: number) => {
    if (ms < 1000) return `${ms}ms`;
    if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
    return `${(ms / 60000).toFixed(1)}m`;
};

const JobQueue = ({ job, isChild }: JobQueueProps) => {
    const retryJobAnalysis = useRetryJobAnalysis();

    const statusConfig: Partial<Record<JobStatus, StatusConfigEntry>> = {
        [JobStatus.Completed]: {
            toneClassName: 'text-success'
        },
        [JobStatus.Running]: {
            toneClassName: 'text-info'
        },
        [JobStatus.Queued]: {
            toneClassName: 'text-warning'
        },
        [JobStatus.Retrying]: {
            toneClassName: 'text-warning'
        },
        [JobStatus.QueuedAfterFailure]: {
            toneClassName: 'text-danger'
        },
        [JobStatus.Failed]: {
            toneClassName: 'text-danger'
        }
    };

    const statusEntry = statusConfig[job.status];
    if (!statusEntry) return null;

    const isFailed = job.status === JobStatus.Failed;
    const isAnalysisJob = job.queueType === 'analysis_processing';

    const analysisId = job.analysisId;

    const handleRetry = async () => {
        if (!analysisId) {
            sileo.error({ title: 'Cannot retry: Invalid job ID' });
            return;
        }

        await retryJobAnalysis(analysisId);
    };

    const showRetryAction = isFailed && isAnalysisJob && Boolean(analysisId);
    const progress = readJobProgress(job);
    const progressLabel = progress
        ? [progress.value !== undefined ? formatProgressPercent(progress.value) : undefined, progress.text].filter(Boolean).join(' · ')
        : '';

    return (
        <div
            className={cn(
                'flex flex-row items-center justify-between gap-3 min-h-10 px-2 py-1.5 rounded-lg focus-within:shadow-[0_0_0_1px_var(--border),0_0_0_4px_color-mix(in_srgb,var(--focus)_28%,transparent)]',
                isChild && 'ml-2 border-l border-border rounded-none'
            )}
        >
            <div className='flex flex-col gap-1 flex-1 min-w-0'>
                <h3 className={cn('text-xs font-medium truncate tracking-[0.15px] leading-[1.2]', statusEntry.toneClassName)}>
                    {getJobDisplayName(job)}
                </h3>
                <div className='flex flex-row items-center flex-wrap gap-2'>
                    {job.timestamp && (
                        <p className={cn('text-xs leading-[1.3]', statusEntry.toneClassName)}>
                            {formatDistanceToNow(new Date(job.timestamp), { addSuffix: true })}
                        </p>
                    )}
                    {job.processingTimeMs && job.status === JobStatus.Completed && (
                        <span className='text-xs text-muted opacity-70 whitespace-nowrap'>• {formatDuration(job.processingTimeMs)}</span>
                    )}
                </div>
                {job.error && (
                    <p className='text-xs text-danger leading-[1.3] mt-1'>{describeJobError(job.error)}</p>
                )}
                {progress && (
                    <div className='mt-0.5 flex flex-col gap-1'>
                        <JobProgressBar value={progress.value} label={`${getJobDisplayName(job)} progress`} />
                        <p className='truncate text-xs leading-[1.3] text-muted' title={progressLabel}>{progressLabel}</p>
                    </div>
                )}
            </div>
            <div className='flex flex-row items-center gap-3'>
                {showRetryAction && (
                    <Button
                        variant='outline'
                        size='sm'
                        onPress={handleRetry}
                        className='min-w-20'
                    >
                        <Redo2 />
                        Retry
                    </Button>
                )}
            </div>
        </div>
    );
};

export default JobQueue;
