import type { tags } from 'typia';

export interface ListTrajectoriesInput{
    page?: number & tags.Default<1>;
    limit?: number & tags.Default<20>;
    folderId?: string;
    search?: string;
}

export interface ListPublicTrajectoriesInput{
    page?: number & tags.Default<1>;
    limit?: number & tags.Default<20>;
    search?: string;
}

export interface ListSampleSimulationsInput{}

export interface GetTrajectoryInput{
    trajectoryId: string;
}

export interface GetTrajectoryTeamMetricsInput{}

export interface UpdateTrajectoryInput{
    trajectoryId: string;
    name: string;
    isPublic: boolean;
}

// An AI tool clones with the same input the route takes.
export type { CloneTrajectoryInput } from './http';

export interface MoveTrajectoryInput{
    trajectoryId: string;
    folderId: string | null;
}

export interface DeleteTrajectoryInput{
    trajectoryId: string;
    reason?: string;
}

export interface DeleteTrajectoryFolderInput{
    folderId: string;
    reason?: string;
}
