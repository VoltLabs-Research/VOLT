import { JobStatus } from '@volt/contracts/modules/jobs/domain';
import { computeGroupStatus } from '@/modules/jobs/utils/job-status-semantics';
import { createSocketQuery } from '@/shared/query/create-query';
import queryClient from '@/shared/query/query-client';
import useTeamJobsStore from '../store/use-team-jobs-store';
import { jobsRoutes } from '@volt/contracts/modules/jobs/routes';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { useRef } from 'react';
import type { FrameJobGroup, Job, TrajectoryJobGroup } from '@volt/contracts/modules/jobs/domain';
import { buildKeys } from '@/shared/query/query-keys';
import { registerPreservedQueryKey } from '@/shared/utils/app-cleanup-registry';

type TeamJobsQueryKeys = Record<'groups', void>;

const TEAM_JOBS_QUERY_KEYS = buildKeys<TeamJobsQueryKeys>('team-jobs');

registerPreservedQueryKey(TEAM_JOBS_QUERY_KEYS.groups()[0] as string);

export const teamJobsGroups = createSocketQuery<void, TrajectoryJobGroup[]>(TEAM_JOBS_QUERY_KEYS.groups, {
    initialData: []
});

export const setTeamJobsGroupsQueryData = (groups: TrajectoryJobGroup[]): void => {
    queryClient.setQueryData<TrajectoryJobGroup[]>(TEAM_JOBS_QUERY_KEYS.groups(), groups);
};

export const updateTeamJobsGroupsQueryData = (
    updater: (groups: TrajectoryJobGroup[]) => TrajectoryJobGroup[]
): void => {
    queryClient.setQueryData<TrajectoryJobGroup[]>(
        TEAM_JOBS_QUERY_KEYS.groups(),
        (currentGroups) => updater(currentGroups ?? [])
    );
};

const getTeamJobsGroupsQueryData = (): TrajectoryJobGroup[] => (
    queryClient.getQueryData<TrajectoryJobGroup[]>(TEAM_JOBS_QUERY_KEYS.groups()) ?? []
);

const getLatestTimestamp = (jobs: Job[], fallbackTimestamp: string): string => {
    return jobs.reduce((latestTimestamp, job) => {
        return job.timestamp > latestTimestamp ? job.timestamp : latestTimestamp;
    }, fallbackTimestamp);
};

const syncFrameGroup = (frameGroup: FrameJobGroup): FrameJobGroup => ({
    ...frameGroup,
    overallStatus: computeGroupStatus(frameGroup.jobs)
});

const syncTrajectoryGroup = (group: TrajectoryJobGroup): TrajectoryJobGroup | null => {
    const frameGroups = group.frameGroups
        .filter((frameGroup) => frameGroup.jobs.length > 0)
        .map(syncFrameGroup);

    if (frameGroups.length === 0) {
        return null;
    }

    const jobs = frameGroups.flatMap((frameGroup) => frameGroup.jobs);

    return {
        ...group,
        frameGroups,
        overallStatus: computeGroupStatus(jobs),
        completedCount: jobs.filter((job) => job.status === JobStatus.Completed).length,
        totalCount: jobs.length,
        latestTimestamp: getLatestTimestamp(jobs, group.latestTimestamp)
    };
};

const mapTrajectoryGroups = (
    groups: TrajectoryJobGroup[],
    trajectoryId: string,
    transformJobs: (jobs: Job[]) => Job[]
): TrajectoryJobGroup[] => {
    return groups
        .map((group) => {
            if (group.trajectoryId !== trajectoryId) {
                return group;
            }

            return {
                ...group,
                frameGroups: group.frameGroups.map((frameGroup) => ({
                    ...frameGroup,
                    jobs: transformJobs(frameGroup.jobs)
                }))
            };
        })
        .map(syncTrajectoryGroup)
        .filter((group): group is TrajectoryJobGroup => group !== null);
};

const markFailedJobsForRetryInTrajectory = (
    groups: TrajectoryJobGroup[],
    trajectoryId: string
): TrajectoryJobGroup[] => {
    return mapTrajectoryGroups(groups, trajectoryId, (jobs) =>
        jobs.map((job): Job => {
            if (job.status !== JobStatus.Failed) {
                return job;
            }

            return {
                ...job,
                status: JobStatus.QueuedAfterFailure
            };
        })
    );
};

// The DELETE answers the team's jobs as they are now, so they replace what is shown.
export const useRemoveRunningJobsMutation = () => useMutation(jobsRoutes.removeRunningJobs, {
    onSuccess: (result) => {
        setTeamJobsGroupsQueryData(result.groups);
        useTeamJobsStore.getState().setLatestAppliedRevision(result.revision);
    }
});

/**
 * The trajectory's failed jobs show as queued while the retry is on its way; a refusal puts them
 * back, and so does an answer that retried nothing.
 */
export const useRetryFailedJobsMutation = () => {
    const rollbackRef = useRef<() => void>(undefined);

    return useMutation(jobsRoutes.retryFailedJobs, {
        optimistic: ({ trajectoryId }) => {
            const previousGroups = getTeamJobsGroupsQueryData();
            setTeamJobsGroupsQueryData(markFailedJobsForRetryInTrajectory(previousGroups, trajectoryId));
            const rollback = () => setTeamJobsGroupsQueryData(previousGroups);
            rollbackRef.current = rollback;
            return rollback;
        },
        onSuccess: (result) => {
            if (result.retriedFrames === 0) rollbackRef.current?.();
        }
    });
};
