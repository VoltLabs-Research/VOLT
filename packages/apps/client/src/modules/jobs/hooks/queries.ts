import { JobStatus } from '@volt/contracts/modules/jobs/domain';
import { computeGroupStatus } from '@/modules/jobs/utils/job-status-semantics';
import useTeamJobsStore from '../store/use-team-jobs-store';
import { jobsRoutes } from '@volt/contracts/modules/jobs/routes';
import { setData, updateData } from '@pollium/readable-react/query/data';
import { useQuery } from '@pollium/readable-react/query/useQuery';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { useRef } from 'react';
import type { FrameJobGroup, Job, TeamJobsSnapshot, TrajectoryJobGroup } from '@volt/contracts/modules/jobs/domain';

const NO_GROUPS: TrajectoryJobGroup[] = [];

const teamTarget = (teamId: string) => ({ path: { teamId } });

/**
 * The selected team's jobs: read once, then kept current by the browser channel's team.jobs.initial
 * (a whole snapshot) and team.job.updated (one job), which write the same answer. It never goes stale
 * by itself, since the channel is what changes it.
 */
export const useTeamJobsGroups = (): TrajectoryJobGroup[] => {
    const { data } = useQuery(jobsRoutes.list, undefined, {
        select: (snapshot) => snapshot.groups,
        staleMs: Infinity
    });
    return data ?? NO_GROUPS;
};

export const setTeamJobsSnapshot = (teamId: string, snapshot: TeamJobsSnapshot): void => {
    setData(jobsRoutes.list, teamTarget(teamId), snapshot);
};

export const updateTeamJobsGroupsQueryData = (
    teamId: string,
    updater: (groups: TrajectoryJobGroup[]) => TrajectoryJobGroup[]
): void => {
    setData(jobsRoutes.list, teamTarget(teamId), (current) => current && {
        ...current,
        groups: updater(current.groups)
    });
};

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
        const { currentTeamId, setLatestAppliedRevision } = useTeamJobsStore.getState();
        if (!currentTeamId) return;

        setTeamJobsSnapshot(currentTeamId, {
            revision: result.revision,
            groups: result.groups
        });
        setLatestAppliedRevision(result.revision);
    }
});

/**
 * The trajectory's failed jobs show as queued while the retry is on its way; a refusal puts them
 * back, and so does an answer that retried nothing.
 */
export const useRetryFailedJobsMutation = () => {
    const rollbackRef = useRef<() => void>(undefined);

    return useMutation(jobsRoutes.retryFailedJobs, {
        optimistic: ({ trajectoryId }, { path }) => {
            const teamId = String(path.teamId);
            const rollback = updateData(jobsRoutes.list, (snapshot, target) => target.path?.teamId === teamId
                ? {
                    ...snapshot,
                    groups: markFailedJobsForRetryInTrajectory(snapshot.groups, trajectoryId)
                }
                : undefined);
            rollbackRef.current = rollback;
            return rollback;
        },
        onSuccess: (result) => {
            if (result.retriedFrames === 0) rollbackRef.current?.();
        }
    });
};
